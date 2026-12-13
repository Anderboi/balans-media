"use client";

import type { JSONContent } from "@tiptap/core";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { removeStudioVariant, saveStudioMaterial, saveStudioVariant } from "@/app/studio/actions";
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

function VariantEditor({ userId, itemId, platform, format, initial, publication, today, allowEmpty, expanded, hasHistory, onRemove }: {
  userId: string; itemId: string; platform: Platform; format: Format; initial?: StudioVariant;
  publication?: Publication; today: string; allowEmpty: boolean; expanded: boolean;
  hasHistory: boolean; onRemove: () => void;
}) {
  const [text, setText] = useState(initial?.text_body ?? "");
  const [hashtags, setHashtags] = useState(initial?.hashtags ?? "");
  const [revision, setRevision] = useState<number | null>(initial?.revision ?? null);
  const [createdAt, setCreatedAt] = useState(initial?.created_at);
  const [entry, setEntry] = useState(publication);
  const [pending, setPending] = useState(false);
  const savingVariant = useRef(false);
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
      : revision === null ? "Новая" : "Без плана";

  async function saveVariant(): Promise<string | null> {
    if (savingVariant.current) return "Дождитесь окончания сохранения площадки.";
    savingVariant.current = true;
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await saveStudioVariant(userId, { itemId, platform: platform.key, revision, createdAt, text, hashtags });
      if (result.error) return result.error;
      setRevision(revision === null ? 0 : revision + 1);
      if (result.createdAt) setCreatedAt(result.createdAt);
      return null;
    } catch {
      return "Не удалось сохранить площадку. Попробуйте ещё раз.";
    } finally {
      savingVariant.current = false;
      setPending(false);
    }
  }

  async function save() {
    const error = await saveVariant();
    setFeedback(error ? { text: error, error: true } : { text: "Площадка сохранена." });
  }

  async function remove() {
    if (deleting.current || pending || archived) return;
    deleting.current = true;
    setRemoving(true);
    setRemoveError("");
    try {
      if (revision !== null) {
        const result = await removeStudioVariant(userId, { itemId, platform: platform.key, revision, createdAt, confirmed: true });
        if (result.error) {
          setRemoveError(result.error);
          return;
        }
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
      <summary><strong>{label}</strong><span>{scheduleLabel}</span></summary>
      <div className="idea-form variant-form">
        <label htmlFor={`${key}-text`}>Текст публикации</label>
        <textarea id={`${key}-text`} rows={5} maxLength={30_000} value={text} onChange={(event) => setText(event.target.value)} />
        <label htmlFor={`${key}-hashtags`}>Хештеги</label>
        <input id={`${key}-hashtags`} maxLength={1000} value={hashtags} onChange={(event) => setHashtags(event.target.value)} />
        {(text || hashtags) && (
          <details className="variant-preview">
            <summary>Предпросмотр</summary>
            <p>{[text, hashtags].filter(Boolean).join("\n\n")}</p>
          </details>
        )}
        <div className="form-actions">
          <Button variant="ghost" onClick={copy} disabled={!text && !hashtags}>Копировать</Button>
          <Button onClick={save} disabled={pending || (!allowEmpty && !text.trim() && revision === null)}>{pending ? "Сохраняем…" : revision === null ? "Сохранить площадку" : "Сохранить текст"}</Button>
        </div>
        {revision === null && format !== "video" && <p className="muted">Сохраните площадку, чтобы выбрать дату или добавить в резерв.</p>}
        {feedback && <p className={feedback.error ? "form-error" : "editor-feedback"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </div>
      {(revision !== null || format === "video") && <PublicationControl userId={userId} itemId={itemId}
        platform={platform.key} format={format} today={today} entry={entry} onChange={setEntry}
        disabled={pending || removing} savePlatform={revision === null ? saveVariant : undefined} />}
      {archived ? <p className="mt-2 text-xs text-muted-foreground">У площадки есть опубликованные выпуски в архиве.</p>
        : <div className="mt-2">
          <Button variant="ghost" className="text-destructive hover:bg-destructive/10" disabled={pending || removing}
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
              {revision === null
                ? `Черновик для «${label}» будет закрыт, введённый текст будет потерян.`
                : `Версия для «${label}», её текст, хештеги и неопубликованные выпуски будут удалены из материала, резерва и графика.`}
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
  const [draft, setDraft] = useState(() => ({
    title: material.title, status: material.status,
    document: material.format === "article" ? material.document : null,
    slides: material.format === "carousel" ? material.document?.slides ?? null : null,
    text: material.text_body, sourceUrl: material.source_url ?? "",
  }));
  const [saved, setSaved] = useState({ draft, revision: material.revision });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [chosenPlatforms, setChosenPlatforms] = useState<string[]>([]);
  const [platformToAdd, setPlatformToAdd] = useState("");
  const [removedPlatforms, setRemovedPlatforms] = useState<ReadonlySet<string>>(() => new Set());
  const [platformFeedback, setPlatformFeedback] = useState("");
  const platformPicker = useRef<HTMLSelectElement>(null);
  const busy = useRef(false);
  const dirty = saved.draft !== draft;
  const byPlatform = new Map(variants.filter(({ platform_key }) => !removedPlatforms.has(platform_key))
    .map((variant) => [variant.platform_key, variant]));
  const entriesByPlatform = new Map(publications.filter(({ platform_key }) => !removedPlatforms.has(platform_key))
    .map((entry) => [entry.platform_key, entry]));
  const visiblePlatforms = platforms.filter(({ key }) => byPlatform.has(key) || chosenPlatforms.includes(key));
  const availablePlatforms = platforms.filter((row) => offered(row, material.format)).filter(({ key }) => !byPlatform.has(key) && !chosenPlatforms.includes(key)
    && (material.format !== "video" || publicationMethodsForFormat(key, "video").length > 0));
  const isLinkedFormat = material.format === "carousel" || material.format === "video" ||
    (material.format === "article" && Boolean(material.source_url));
  const isDriveArticle = material.format === "article" && isLinkedFormat;
  const savedSource = httpsLinkSchema.safeParse(saved.draft.sourceUrl);
  const setDocument = useCallback((document: JSONContent) => setDraft((value) => ({ ...value, document })), []);

  async function writeArticle(markdown: string) {
    const root = await resolveMediaRoot(userId);
    if (!root) throw new Error("Подключите рабочую папку или восстановите доступ в Настройках.");
    if (packageFolder) await ensurePackageFolders(root, packageFolder);
    return saveRootFile(root, contentPath(packageFolder, "articles"),
      folderName(draft.title, material.id, "statya") + ".md", markdown);
  }

  const save = useCallback(async () => {
    if (!dirty || busy.current) return;
    const payload = {
      ...draft, sourceUrl: draft.sourceUrl.trim() || null, id: material.id, format: material.format, revision: saved.revision,
    };
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const result = await saveStudioMaterial(userId, payload);
      if (result.error) setError(result.error);
      else setSaved({ draft, revision: saved.revision + 1 });
    } catch {
      setError(networkMessage);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [dirty, draft, material.format, material.id, saved.revision, userId]);

  useEffect(() => {
    if (material.format !== "article" || !dirty || pending || error || !draft.title.trim()) return;
    const timer = window.setTimeout(() => { void save(); }, 1000);
    return () => window.clearTimeout(timer);
  }, [material.format, dirty, pending, error, draft.title, save]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <>
      <div className="material-context">
        <Link href="/studio" className="section-link" onNavigate={(event) => {
          if (dirty && !window.confirm("Выйти из редактора с несохранёнными изменениями?")) event.preventDefault();
        }}>← К материалам</Link>
        <p>{[formats[material.format], packageTitle, ideaTitle ? `Идея «${ideaTitle}»` : null].filter(Boolean).join(" · ")}</p>
        {material.format === "video" && <Link className="section-link" href={`/studio/${material.id}/montage`}
          onNavigate={(event) => {
            if (dirty && !window.confirm("Выйти из редактора с несохранёнными изменениями?")) event.preventDefault();
          }}>Монтаж →</Link>}
      </div>
      <div className="studio-grid material-grid">
        <section className="work-section" aria-labelledby="edit-material">
          <div className="section-heading"><h2 id="edit-material">Редактор</h2></div>
          {material.format === "video" && <MaterialVideoPreview userId={userId} itemId={material.id} output={videoOutput}
            localPath={material.local_video_path ?? undefined} asset={videoPreviewAsset} />}
          <div className="idea-form material-fields">
            <label htmlFor="edit-title">Название</label>
            <input id="edit-title" value={draft.title} maxLength={160}
              onChange={(event) => {
                const title = event.target.value;
                setDraft((value) => ({ ...value, title }));
              }} />
            <label htmlFor="edit-readiness">Готовность материала</label>
            <select id="edit-readiness" value={draft.status}
              onChange={(event) => {
                const status = event.target.value as Readiness;
                setDraft((value) => ({ ...value, status }));
              }}>
              <option value="draft">Черновик</option>
              <option value="ready">Готов</option>
            </select>
            {material.format === "video" && <p className="muted">Готовый ролик можно запланировать без вложений.</p>}
            {isLinkedFormat && <>
              <label htmlFor="edit-source">{isDriveArticle ? "Ссылка на Google Диск" : material.local_video_path ? "Дополнительная HTTPS-ссылка" : "Ссылка на готовый материал"}
                {material.format === "video" && <span> · необязательно</span>}</label>
              <input id="edit-source" type="url" placeholder="https://" value={draft.sourceUrl} maxLength={2048}
                onChange={(event) => {
                  const sourceUrl = event.target.value;
                  setDraft((value) => ({ ...value, sourceUrl }));
                }} />
              {savedSource.success && <a className="section-link" href={savedSource.data} target="_blank" rel="noreferrer">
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
            <ArticleEditor initial={material.document ?? documentFromNote("")} onChange={setDocument} saveToFolder={writeArticle} />
          )}
          {material.format === "carousel" && draft.slides && (
            <div className="material-slides">
              <p className="muted">Порядок слайдов сохраняется в Studio. Файлы читаются с этого устройства.{" "}
                <Link className="folder-inline-link" href="/settings" onNavigate={(event) => {
                  if (dirty && !window.confirm("Выйти из редактора с несохранёнными изменениями?")) event.preventDefault();
                }}>Настройки рабочей папки</Link>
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
          <div className="material-save">
            <p className={error ? "form-error" : "muted"} role={error ? "alert" : "status"}>
              {error || (pending ? "Сохраняем…" : dirty ? "Есть несохранённые изменения" : "Изменения сохранены")}
            </p>
            <Button onClick={save} disabled={!dirty || !draft.title.trim() || pending}>Сохранить</Button>
          </div>
        </section>
        <section className="work-section" aria-labelledby="platform-versions">
          <div className="section-heading"><h2 id="platform-versions">Публикации</h2></div>
          <p className="muted publication-intro">{material.format === "video"
            ? "Добавьте площадку и выберите способ публикации. Из резерва ролик можно назначить на слот графика."
            : "Подготовьте текст и хештеги для каждой площадки, затем выберите дату в графике. После выхода добавьте ссылку на опубликованный пост."}</p>
          {availablePlatforms.length > 0 && <form className="idea-form publication-add" onSubmit={(event) => {
            event.preventDefault();
            if (!availablePlatforms.some(({ key }) => key === platformToAdd)) return;
            setChosenPlatforms((current) => current.includes(platformToAdd) ? current : [...current, platformToAdd]);
            setPlatformFeedback("");
            setPlatformToAdd("");
          }}>
            <label htmlFor="publication-platform">Площадка</label>
            <div>
              <select ref={platformPicker} id="publication-platform" value={platformToAdd} onChange={(event) => setPlatformToAdd(event.target.value)}>
                <option value="">Выберите площадку</option>
                {availablePlatforms.map((row) => <option value={row.key} key={row.key}>{accountLabel(row)}</option>)}
              </select>
              <Button type="submit" variant="outline" disabled={!platformToAdd}>Добавить</Button>
            </div>
          </form>}
          {platformFeedback && <p className="muted mt-2" role="status">{platformFeedback}</p>}
          {visiblePlatforms.map((platform) => (
            <VariantEditor key={platform.key} userId={userId} itemId={material.id}
              platform={platform} format={material.format} initial={byPlatform.get(platform.key)} publication={entriesByPlatform.get(platform.key)}
              today={today} allowEmpty={isLinkedFormat} expanded={openPlatform === platform.key || chosenPlatforms.includes(platform.key)}
              hasHistory={publishedPlatforms.includes(platform.key) && !removedPlatforms.has(platform.key)}
              onRemove={() => {
                setRemovedPlatforms((previous) => new Set([...previous, platform.key]));
                setChosenPlatforms((previous) => previous.filter((key) => key !== platform.key));
                setPlatformFeedback(`Площадка «${platform.label}» удалена.`);
                requestAnimationFrame(() => platformPicker.current?.focus());
              }} />
          ))}
        </section>
      </div>
    </>
  );
}
