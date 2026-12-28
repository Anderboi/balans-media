"use client";

import { MaterialSourceInput } from "./material-source-input";

import type { JSONContent } from "@tiptap/core";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { draftPrefix, readBackups } from "@/lib/studio-drafts";
import { useLeaveWarning, useStudioSave, type SaveState } from "./use-studio-save";
import { inReserve } from "@/lib/schedule-preview";
import { setStudioReadiness, removeStudioVariant, saveStudioMaterial, saveStudioVariant } from "@/app/studio/actions";
import { ArticleEditor } from "@/components/studio/article-editor";
import { SlideList, StoredSlidePreview } from "@/components/studio/carousel-files";
import { PublicationControl } from "@/components/studio/publication-control";
import { MaterialVideoPreview } from "@/components/studio/material-video-preview";
import { Button } from "@/components/ui/button";
import { contentPath, folderName } from "@/lib/file-layout";
import { ensurePackageFolders, resolveMediaRoot, saveRootFile } from "@/lib/media-root";
import { displayDate, httpsLinkSchema, type Publication } from "@/lib/publications";
import { accountLabel, offered } from "@/lib/workspace-settings";
import { publicationLabel, publicationMethodsForFormat } from "@/lib/publication-methods";
import { changeSlideOrder } from "@/lib/studio-import";
import { documentFromNote, formats, type Format, type Platform, type Readiness, type StudioItem, type StudioVariant } from "@/lib/studio";
import { networkMessage } from "@/lib/studio-save";
import type { VideoAsset } from "@/lib/video/model";

type VariantDraft = { text: string; hashtags: string };

function VariantEditor({ writer, userId, itemId, platform, format, initial, publication, today, retryDraft, onTyping, report, expanded, hasHistory, onRemove }: {
  writer: string; userId: string; itemId: string; platform: Platform; format: Format; initial?: StudioVariant;
  publication?: Publication; today: string; retryDraft?: VariantDraft; onTyping: (draft: VariantDraft) => void; expanded: boolean;
  report: (key: string, state: SaveState) => void; hasHistory: boolean; onRemove: () => void;
}) {
  const [savedText, setSavedText] = useState({ text: initial?.text_body ?? "", hashtags: initial?.hashtags ?? "" });
  const [draft, setDraft] = useState(retryDraft ?? savedText);
  const { text, hashtags } = draft;
  // Keep the version the text was based on across unrelated server refreshes.
  const [original] = useState(initial);
  const [revision, setRevision] = useState(initial?.revision ?? 0);
  const createdAt = original?.created_at ?? initial?.created_at;
  const [confirmed, setEntry] = useState(publication);
  const [returning, setReturning] = useState(false);
  const entry = returning && confirmed ? inReserve(confirmed) : confirmed;
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const removeDialog = useRef<HTMLDialogElement>(null);
  const deleting = useRef(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const key = `variant-${platform.key}`;
  const label = publicationLabel(platform.key, entry?.publication_method, platform.label);
  const archived = hasHistory || entry?.status === "published";
  const scheduleLabel = entry?.status === "scheduled" && entry.scheduled_on
    ? `В графике · ${displayDate(entry.scheduled_on, { day: "numeric", month: "short" })}`
    : entry?.status === "published" ? "Опубликовано" : entry?.status === "reserve" ? "В резерве"
      : !initial ? "Добавляем…" : "Без плана";

  const autosave = useStudioSave({
    writer, prefix: draftPrefix(userId, itemId, platform.key),
    value: draft, confirmed: savedText, revision, restore: setDraft,
    blocked: !initial || removing,
    commit: async () => {
      const result = await saveStudioVariant(userId, { itemId, platform: platform.key, revision, createdAt, text, hashtags });
      if (!result.error) {
        setSavedText(draft);
        setRevision(revision + 1);
      }
      return result.error;
    },
  });
  const { pending, dirty } = autosave;
  useEffect(() => {
    report(platform.key, autosave.state);
    return () => report(platform.key, "clean");
  }, [platform.key, report, autosave.state]);

  function change(next: VariantDraft) {
    setDraft(next);
    setFeedback(undefined);
    if (!initial) onTyping(next);
  }

  async function remove() {
    if (!initial || deleting.current || pending || dirty || archived || returning) return;
    deleting.current = true;
    setRemoving(true);
    setRemoveError("");
    try {
      const result = await removeStudioVariant(userId, { itemId, platform: platform.key, revision, createdAt, confirmed: true });
      if (result.error) {
        setRemoveError(result.error);
        return;
      }
      removeDialog.current?.close();
      onRemove();
    } catch {
      setRemoveError("Не удалось удалить площадку. Попробуйте ещё раз.");
    } finally {
      deleting.current = false;
      setRemoving(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText([text, hashtags].filter(Boolean).join("\n\n"));
      setFeedback({ text: "Текст скопирован." });
    } catch {
      setFeedback({ text: "Не удалось скопировать текст.", error: true });
    }
  }

  return (
    <details id={key} className="platform-details" open={expanded || !initial}>
      <summary><strong>{label}</strong><span>{scheduleLabel}{autosave.error ? " · Ошибка сохранения" : dirty ? " · Сохраняем…" : autosave.state === "recover" ? " · Есть черновик" : ""}</span></summary>
      <div className="idea-form variant-form">
        {autosave.recovery}
        <label htmlFor={`${key}-text`}>Текст публикации</label>
        <textarea id={`${key}-text`} rows={5} maxLength={30_000} value={text} onChange={(event) => change({ text: event.target.value, hashtags })} />
        <label htmlFor={`${key}-hashtags`}>Хештеги</label>
        <input id={`${key}-hashtags`} maxLength={1000} value={hashtags} onChange={(event) => change({ text, hashtags: event.target.value })} />
        {(text || hashtags) && (
          <details className="variant-preview">
            <summary>Предпросмотр</summary>
            <p>{[text, hashtags].filter(Boolean).join("\n\n")}</p>
          </details>
        )}
        <div className="form-actions">
          <Button variant="ghost" onClick={copy} disabled={!text && !hashtags}>Копировать</Button>
          {dirty && <Button onClick={autosave.save} disabled={!autosave.ready}>{pending ? "Сохраняем…" : autosave.error ? "Повторить" : "Сохранить сейчас"}</Button>}
        </div>
        {autosave.error && <p className="form-error" role="alert">{autosave.error}</p>}
        {autosave.warning && <p className="form-error" role="alert">{autosave.warning}</p>}
        {feedback && <p className={feedback.error ? "form-error" : "editor-feedback"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </div>
      {initial && <PublicationControl userId={userId} itemId={itemId}
        platform={platform.key} format={format} today={today} entry={entry} onChange={setEntry}
        disabled={pending || dirty || removing} onReturning={setReturning} />}
      {archived ? <p className="mt-2 text-xs text-muted-foreground">У площадки есть опубликованные выпуски в архиве.</p>
        : <div className="mt-2">
          <Button variant="ghost" className="text-destructive hover:bg-destructive/10" disabled={!initial || pending || dirty || removing || returning || autosave.state === "recover"}
            onClick={() => {
              setRemoveError("");
              removeDialog.current?.showModal();
            }}>
            Удалить площадку
          </Button>
          <dialog ref={removeDialog} className="idea-dialog removal-dialog"
            aria-labelledby={`${key}-remove-title`} aria-describedby={`${key}-remove-description`}
            onCancel={(event) => { if (deleting.current) event.preventDefault(); }}>
            <div className="dialog-heading"><h2 id={`${key}-remove-title`}>Удалить площадку?</h2></div>
            <p id={`${key}-remove-description`}>
              {`Версия для «${label}», её текст, хештеги и неопубликованные выпуски будут удалены из материала, резерва и графика.`}
            </p>
            {removeError && <p className="form-error" role="alert">{removeError}</p>}
            <div className="form-actions">
              <Button variant="ghost" disabled={removing} onClick={() => removeDialog.current?.close()}>Отмена</Button>
              <Button variant="outline" className="border-destructive text-destructive" disabled={removing} onClick={remove}>
                {removing ? "Удаляем…" : "Удалить площадку"}
              </Button>
            </div>
          </dialog>
        </div>}
    </details>
  );
}

export function MaterialEditor({ userId, material, platforms, variants, publications, publishedPlatforms, today, openPlatform, packageTitle, packageFolder, ideaTitle, videoOutput, videoPreviewAsset }: {
  userId: string; material: StudioItem; platforms: Platform[]; variants: StudioVariant[];
  publications: Publication[]; publishedPlatforms: string[]; today: string; openPlatform?: string;
  packageTitle?: string; packageFolder?: string; ideaTitle?: string;
  videoOutput?: string; videoPreviewAsset?: VideoAsset;
}) {
  const [writer] = useState(() => crypto.randomUUID());
  const [orphaned, setOrphaned] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const missing = platforms.filter(({ key }) => !variants.some((variant) => variant.platform_key === key)
          && readBackups(localStorage, draftPrefix(userId, material.id, key), { text: "", hashtags: "" }).length);
        setOrphaned(missing.map(({ key }) => key));
      } catch { /* The editor displays the storage warning. */ }
    });
    return () => { active = false; };
  }, [platforms, variants, userId, material.id]);
  const [draft, setDraft] = useState(() => ({
    title: material.title,
    document: material.format === "article" ? material.document : null,
    slides: material.format === "carousel" ? material.document?.slides ?? null : null,
    text: material.text_body, sourceUrl: material.source_url ?? "",
  }));
  const [saved, setSaved] = useState({ draft, revision: material.revision, status: material.status });
  const [pendingStatus, setPendingStatus] = useState<Readiness>();
  const [statusError, setStatusError] = useState("");
  const [articleKey, setArticleKey] = useState(0);
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const report = useCallback((key: string, state: SaveState) => {
    setStates((current) => ({ ...current, [key]: state }));
  }, []);
  const [added, setAdded] = useState<StudioVariant[]>([]);
  const [adding, setAdding] = useState("");
  const [retryDrafts, setRetryDrafts] = useState<Record<string, VariantDraft>>({});
  const [addError, setAddError] = useState("");
  const addingPlatform = useRef(false);
  const [platformToAdd, setPlatformToAdd] = useState("");
  const [removedPlatforms, setRemovedPlatforms] = useState<ReadonlySet<string>>(() => new Set());
  const [platformFeedback, setPlatformFeedback] = useState("");
  const platformPicker = useRef<HTMLSelectElement>(null);
  const busy = useRef(false);

  const byPlatform = new Map(variants.filter(({ platform_key }) => !removedPlatforms.has(platform_key))
    .map((variant) => [variant.platform_key, variant]));
  for (const variant of added) byPlatform.set(variant.platform_key, variant);
  const entriesByPlatform = new Map(publications.filter(({ platform_key }) => !removedPlatforms.has(platform_key))
    .map((entry) => [entry.platform_key, entry]));
  const visiblePlatforms = platforms.filter(({ key }) => byPlatform.has(key) || adding === key);
  const availablePlatforms = platforms.filter((row) => offered(row, material.format)).filter(({ key }) => !byPlatform.has(key) && adding !== key
    && (material.format !== "video" || publicationMethodsForFormat(key, "video").length > 0));
  const isDriveArticle = material.format === "article" && Boolean(material.source_url);
  const isLinkedFormat = material.format === "carousel" || material.format === "video" || isDriveArticle;
  const savedSource = httpsLinkSchema.safeParse(saved.draft.sourceUrl);
  const setDocument = useCallback((document: JSONContent) => setDraft((value) => ({ ...value, document })), []);

  async function addPlatform(key: string) {
    if (addingPlatform.current || !availablePlatforms.some((row) => row.key === key)) return;
    addingPlatform.current = true;
    setAdding(key);
    setPlatformFeedback("");
    setAddError("");
    setPlatformToAdd("");
    try {
      const result = await saveStudioVariant(userId, {
        itemId: material.id, platform: key, revision: null, text: "", hashtags: "",
      });
      if (!result.createdAt) {
        setAddError(result.error || networkMessage);
        setPlatformToAdd(key);
        return;
      }
      const variant = { platform_key: key, revision: 0, created_at: result.createdAt, text_body: "", hashtags: "" };
      setAdded((rows) => [...rows, variant]);
      setRetryDrafts((drafts) => {
        const next = { ...drafts };
        delete next[key];
        return next;
      });
    } catch {
      setAddError(networkMessage);
      setPlatformToAdd(key);
    } finally {
      setAdding("");
      addingPlatform.current = false;
    }
  }

  async function writeArticle(markdown: string) {
    const root = await resolveMediaRoot(userId);
    if (!root) throw new Error("Подключите рабочую папку или восстановите доступ в Настройках.");
    if (packageFolder) await ensurePackageFolders(root, packageFolder);
    return saveRootFile(root, contentPath(packageFolder, "articles"),
      folderName(draft.title, material.id, "statya") + ".md", markdown);
  }

  async function changeReadiness(status: Readiness) {
    if (busy.current || autosave.pending || status === saved.status) return;
    busy.current = true;
    setPendingStatus(status);
    setStatusError("");
    try {
      const { revision, error } = await setStudioReadiness(userId, { id: material.id, revision: saved.revision, status });
      if (revision === undefined) setStatusError(error ?? networkMessage);
      else setSaved((current) => ({ ...current, status, revision }));
    } catch {
      setStatusError(networkMessage);
    } finally {
      busy.current = false;
      setPendingStatus(undefined);
    }
  }

  const autosave = useStudioSave({
    writer, prefix: draftPrefix(userId, material.id, "material/" + material.format),
    value: draft, confirmed: saved.draft, revision: saved.revision,
    blocked: !!pendingStatus,
    invalid: draft.title.trim() ? "" : "Введите название материала.",
    restore: (next) => {
      setDraft(next);
      setArticleKey((key) => key + 1);
    },
    commit: async () => {
      const result = await saveStudioMaterial(userId, {
        ...draft, status: saved.status, sourceUrl: draft.sourceUrl.trim() || null,
        id: material.id, format: material.format, revision: saved.revision,
      });
      if (!result.error) setSaved({ draft, status: saved.status, revision: saved.revision + 1 });
      return result.error;
    },
  });
  const pending = autosave.pending || !!pendingStatus;
  const all = [autosave.state, ...Object.values(states)];
  const failed = all.includes("failed") || !!statusError || !!addError;
  const waiting = all.includes("waiting") || all.includes("saving") || !!adding || pending;
  const retry = Object.keys(retryDrafts).length > 0;
  const missing = availablePlatforms.filter(({ key }) => orphaned.includes(key) || retryDrafts[key]);
  useLeaveWarning(waiting || all.includes("failed") || retry);
  const summary = failed ? "Не всё сохранено. Проверьте поля материала и площадки."
    : waiting ? "Сохраняем…" : retry || missing.length || all.includes("recover") ? "Есть локальные черновики" : "Все изменения сохранены";

  return (
    <>
      <div className="material-context">
        <Link href="/studio" className="section-link">← К материалам</Link>
        <p>{[formats[material.format], packageTitle, ideaTitle ? `Идея «${ideaTitle}»` : null].filter(Boolean).join(" · ")}</p>
        {material.format === "video" && <Link className="section-link" href={`/studio/${material.id}/montage`}>Монтаж →</Link>}
      </div>
      <div className="material-save">
        <p className={failed ? "form-error" : "muted"} role="status">{summary}</p>
        {autosave.dirty && <Button onClick={autosave.save} disabled={!autosave.ready}>
          {autosave.error ? "Повторить" : "Сохранить сейчас"}
        </Button>}
      </div>
      {autosave.recovery}
      {autosave.error && <p className="form-error" role="alert">{autosave.error}</p>}
      {autosave.warning && <p className="form-error" role="alert">{autosave.warning}</p>}
      <div className="studio-grid material-grid">
        <section className="work-section" aria-labelledby="edit-material">
          <div className="section-heading"><h2 id="edit-material">Редактор</h2></div>
          {material.format === "video" && <MaterialVideoPreview userId={userId} itemId={material.id} output={videoOutput}
            localPath={material.local_video_path ?? undefined} asset={videoPreviewAsset} />}
          <div className="idea-form material-fields">
            {material.planning_note && <div>
              <p className="text-sm font-medium">Описание из графика</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{material.planning_note}</p>
            </div>}
            <label htmlFor="edit-title">Название</label>
            <input id="edit-title" value={draft.title} maxLength={160}
              onChange={(event) => {
                const title = event.target.value;
                setDraft((value) => ({ ...value, title }));
              }} />
            <label htmlFor="edit-readiness">Готовность материала</label>
            <select id="edit-readiness" value={pendingStatus ?? saved.status} disabled={pending}
              onChange={(event) => void changeReadiness(event.target.value as Readiness)}>
              <option value="draft">Черновик</option>
              <option value="ready">Готов</option>
            </select>
            {statusError && <p className="form-error" role="alert">{statusError}</p>}
            {material.format === "video" && <p className="muted">Готовый ролик можно запланировать без вложений.</p>}
            {isLinkedFormat && <>
              <label htmlFor="edit-source">{isDriveArticle ? "Ссылка на Google Диск" : material.local_video_path ? "Дополнительная ссылка или путь" : "Ссылка или путь к готовому материалу"}
                {material.format === "video" && <span> · необязательно</span>}</label>
              {isDriveArticle
                ? <input id="edit-source" type="url" placeholder="https://" value={draft.sourceUrl} maxLength={2048}
                    onChange={(event) => setDraft({ ...draft, sourceUrl: event.target.value })} />
                : <MaterialSourceInput id="edit-source" value={draft.sourceUrl}
                    onChange={(sourceUrl) => setDraft((value) => ({ ...value, sourceUrl }))} />}
              {savedSource.success && draft.sourceUrl === saved.draft.sourceUrl && <a className="section-link" href={savedSource.data} target="_blank" rel="noreferrer">
                {isDriveArticle ? "Открыть на Google Диске" : "Открыть материал"}
              </a>}
            </>}
            {material.format === "post" && <>
              <label htmlFor="edit-post">Текст поста</label>
              <textarea id="edit-post" rows={12} maxLength={50_000} value={draft.text}
                onChange={(event) => {
                  const text = event.target.value;
                  setDraft((value) => ({ ...value, text }));
                }} />
            </>}
          </div>
          {material.format === "article" && (
            <ArticleEditor key={articleKey} initial={draft.document ?? documentFromNote("")} onChange={setDocument} saveToFolder={writeArticle} />
          )}
          {material.format === "carousel" && draft.slides && (
            <div className="material-slides">
              <p className="muted">Порядок слайдов сохраняется в Studio. Файлы читаются с этого устройства.{" "}
                <Link className="folder-inline-link" href="/settings">Настройки рабочей папки</Link>
              </p>
              <SlideList slides={draft.slides}
                renderPreview={(slide) => <StoredSlidePreview userId={userId} itemId={material.id} slide={slide}
                  onRelink={(path) => setDraft((current) => ({
                    ...current, slides: current.slides?.map((entry) => entry.id === slide.id ? { ...entry, relativePath: path } : entry) ?? null,
                  }))} />}
                onMove={(index, direction) => setDraft((current) => ({
                  ...current, slides: current.slides ? changeSlideOrder(current.slides, index, direction) : null,
                }))} />
            </div>
          )}
        </section>
        <section className="work-section" aria-labelledby="platform-versions">
          <div className="section-heading"><h2 id="platform-versions">Публикации</h2></div>
          <p className="muted publication-intro">{material.format === "video"
            ? "Добавьте площадку и выберите способ публикации. Из резерва ролик можно назначить на слот графика."
            : "Подготовьте текст и хештеги для каждой площадки, затем выберите дату в графике. После выхода добавьте ссылку на опубликованный пост."}</p>
          {missing.length > 0 && <p className="muted" role="status">
            Чтобы продолжить работу с черновиком, добавьте площадку «{missing.map(accountLabel).join("», «")}».
          </p>}
          {availablePlatforms.length > 0 && <form className="idea-form publication-add" onSubmit={(event) => {
            event.preventDefault();
            void addPlatform(platformToAdd);
          }}>
            <label htmlFor="publication-platform">Площадка</label>
            <div>
              <select ref={platformPicker} disabled={!!adding} id="publication-platform" value={platformToAdd} onChange={(event) => setPlatformToAdd(event.target.value)}>
                <option value="">Выберите площадку</option>
                {availablePlatforms.map((row) => <option value={row.key} key={row.key}>{accountLabel(row)}</option>)}
              </select>
              <Button type="submit" variant="outline" disabled={!!adding || !platformToAdd}>Добавить</Button>
            </div>
          </form>}
          {addError && <p className="form-error" role="alert">{addError}</p>}
          {platformFeedback && <p className="muted mt-2" role="status">{platformFeedback}</p>}
          {visiblePlatforms.map((platform) => (
            <VariantEditor writer={writer} report={report} key={platform.key} userId={userId} itemId={material.id}
              platform={platform} format={material.format} initial={adding === platform.key ? undefined : byPlatform.get(platform.key)} publication={entriesByPlatform.get(platform.key)}
              today={today} retryDraft={retryDrafts[platform.key]}
              onTyping={(value) => setRetryDrafts((current) => ({ ...current, [platform.key]: value }))}
              expanded={openPlatform === platform.key || added.some((row) => row.platform_key === platform.key)}
              hasHistory={publishedPlatforms.includes(platform.key) && !removedPlatforms.has(platform.key)}
              onRemove={() => {
                setRemovedPlatforms((previous) => new Set([...previous, platform.key]));
                setAdded((rows) => rows.filter((row) => row.platform_key !== platform.key));
                setPlatformFeedback(`Площадка «${platform.label}» удалена.`);
                requestAnimationFrame(() => platformPicker.current?.focus());
              }} />
          ))}
        </section>
      </div>
    </>
  );
}
