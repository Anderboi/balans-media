"use client";

import { ArrowLeft, CheckCheck, Clapperboard, Copy, Eye, FileText, GalleryHorizontalEnd, Layers3, Lightbulb, Maximize2, Pencil, PencilLine, Plus, SquarePen } from "lucide-react";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { IconButton } from "@/components/ui/icon-button";
import styles from "./material-editor.module.css";
import { MaterialSourceInput } from "./material-source-input";

import type { JSONContent } from "@tiptap/core";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { draftPrefix, readBackups } from "@/lib/studio-drafts";
import { useLeaveWarning, useStudioSave, type SaveState } from "./use-studio-save";
import { inReserve } from "@/lib/schedule-preview";
import { setStudioReadiness, removeStudioVariant, saveStudioMaterial, saveStudioVariant } from "@/app/studio/actions";
import { ArticleEditor } from "@/components/studio/article-editor";
import { EditSlidesDialog, SlideList, StoredSlidePreview } from "@/components/studio/carousel-files";
import { PublicationControl } from "@/components/studio/publication-control";
import { MaterialVideoPreview } from "@/components/studio/material-video-preview";
import { Button } from "@/components/ui/button";
import { contentPath, folderName } from "@/lib/file-layout";
import { ensurePackageFolders, resolveMediaRoot, saveRootFile } from "@/lib/media-root";
import { displayDate, httpsLinkSchema, type Publication } from "@/lib/publications";
import { accountLabel, offered } from "@/lib/workspace-settings";
import { publicationLabel, publicationMethodsForFormat } from "@/lib/publication-methods";
import { changeSlideOrder } from "@/lib/studio-import";
import { documentFromNote, formats, maxCarouselSlides, type Format, type Platform, type Readiness, type StudioItem, type StudioVariant } from "@/lib/studio";
import { networkMessage } from "@/lib/studio-save";
import type { VideoAsset } from "@/lib/video/model";

type VariantDraft = { text: string; hashtags: string };

function VariantEditor({ writer, userId, itemId, platform, format, initial, releases, deferredAvailable, mainText, primary, today, retryDraft, onTyping, report, expanded, hasHistory, onRemove }: {
  writer: string; userId: string; itemId: string; platform: Platform; format: Format; initial?: StudioVariant;
  releases: Publication[]; deferredAvailable: boolean; mainText?: string; primary: boolean; today: string; retryDraft?: VariantDraft; onTyping: (draft: VariantDraft) => void; expanded: boolean;
  report: (key: string, state: SaveState) => void; hasHistory: boolean; onRemove: () => void;
}) {
  const [savedText, setSavedText] = useState({ text: initial?.text_body ?? "", hashtags: initial?.hashtags ?? "" });
  const [draft, setDraft] = useState(retryDraft ?? savedText);
  const { text, hashtags } = draft;
  // Keep the version the text was based on across unrelated server refreshes.
  const [original] = useState(initial);
  const [revision, setRevision] = useState(initial?.revision ?? 0);
  const createdAt = original?.created_at ?? initial?.created_at;
  const [entries, setEntries] = useState(releases);
  const [index, setIndex] = useState(0);
  const confirmed = entries[index];
  const [buffer, setBuffer] = useState<VariantDraft | null>(null);
  const [preview, setPreview] = useState(false);
  const card = useRef<HTMLElement>(null);
  const available = !!initial;
  useEffect(() => {
    if (expanded && available) card.current?.scrollIntoView({ block: "nearest" });
  }, [expanded, available]);
  const [returning, setReturning] = useState(false);
  const entry = returning && confirmed ? inReserve(confirmed) : confirmed;
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const removeDialog = useRef<HTMLDialogElement>(null);
  const deleting = useRef(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const key = `variant-${platform.key}`;
  const label = publicationLabel(platform.key, entry?.publication_method, platform.label);
  const [publishedHere, setPublishedHere] = useState(false);
  const archived = hasHistory || publishedHere || entries.some(row => row.status === "published");
  const scheduleLabel = entry?.status === "scheduled" && entry.scheduled_on
    ? `${entry.platform_deferred ? "Отложено" : "В графике"} · ${displayDate(entry.scheduled_on, { day: "numeric", month: "short" })}`
    : entry?.status === "published" ? "Опубликовано" : entry?.status === "reserve" ? "В резерве"
      : !initial ? "Добавляем…" : "Без плана";

  const autosave = useStudioSave({
    writer, prefix: draftPrefix(userId, itemId, platform.key),
    // Keep unapplied edits recoverable locally without committing a cancelled dialog.
    value: buffer ?? draft, confirmed: savedText, revision, restore: setDraft,
    blocked: !initial || removing || !!buffer,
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

  const summary = !text ? "Текст не добавлен" : text === mainText ? "Совпадает с основным текстом"
    : (mainText === undefined ? "" : "Отдельная версия · ") + text.length + " зн.";
  const reusing = mainText !== undefined && mainText !== buffer?.text && !!mainText;
  const changed = buffer && (buffer.text !== text || buffer.hashtags !== hashtags);
  return (
    <article ref={card} id={key} className={styles.platform} aria-labelledby={key + "-label"}>
      {entries.length > 1 && <select className={styles.select} aria-label={"Выпуск · " + platform.label}
        value={index} disabled={returning} onChange={event => setIndex(Number(event.target.value))}>
        {entries.map((row, i) => <option key={row.id} value={i}>
          {publicationLabel(platform.key, row.publication_method, platform.label)}
          {row.platform_deferred ? " · Отложено" : row.status === "reserve" ? " · Резерв" : ""}
        </option>)}
      </select>}
      <div className={styles.platformTitle}>
        <h3 id={key + "-label"}>{label}</h3>
        <span className={styles.badge} data-status={entry?.status} role="status">{scheduleLabel}</span>
      </div>
      <p className={styles.help}>{summary}</p>
      {hashtags && <p className={styles.tags}>{hashtags}</p>}
      <div className={styles.row}>
        <Button variant="ghost" className="-ml-2 px-2" disabled={removing} onClick={() => setBuffer(draft)}>
          <PencilLine size={16} />{text ? "Изменить текст" : "Добавить текст"}
        </Button>
        <div className="flex">
          <IconButton icon={Eye} label={"Предпросмотр · " + label} variant="ghost" disabled={!text && !hashtags} onClick={() => setPreview(true)} />
          <IconButton icon={Copy} label={"Копировать · " + label} variant="ghost" disabled={!text && !hashtags} onClick={copy} />
        </div>
      </div>
      {preview && <SchedulePlanningDialog id={key + "-preview"} title={"Предпросмотр · " + label} onClose={() => setPreview(false)}>
        <p className={styles.preview}>{[text, hashtags].filter(Boolean).join("\n\n")}</p>
      </SchedulePlanningDialog>}
      {buffer && <SchedulePlanningDialog id={key + "-version"} title={"Версия для " + platform.label}
        description={mainText === undefined ? "Текст и хештеги этой площадки." : "Правки основного текста сюда автоматически не переносятся."}
        onClose={() => setBuffer(null)} footer={<>
          <Button variant="ghost" onClick={() => setBuffer(null)}>Отмена</Button>
          <Button onClick={() => { if (changed) change(buffer); setBuffer(null); }}>Применить</Button>
        </>}>
        <div className="idea-form mt-0">
          <div className={styles.row}>
            <label htmlFor={key + "-text"}>Текст публикации</label>
            {reusing && <Button variant="ghost" size="sm" disabled={mainText.length > 30000}
              onClick={() => {
                if (!buffer.text || window.confirm("Заменить текст версии основным текстом? Хештеги сохранятся.")) {
                  setBuffer({ ...buffer, text: mainText });
                }
              }}>Взять основной текст</Button>}
          </div>
          {reusing && mainText.length > 30000 && <p>Основной текст длиннее 30 000 знаков. Перенесите нужную часть вручную.</p>}
          <textarea id={key + "-text"} rows={10} maxLength={30000} value={buffer.text}
            onChange={event => setBuffer({ ...buffer, text: event.target.value })} />
          <small className={styles.help}>{buffer.text && buffer.text === mainText ? "Совпадает с основным текстом" : buffer.text.length + " зн."}</small>
          <label htmlFor={key + "-hashtags"}>Хештеги</label>
          <input id={key + "-hashtags"} maxLength={1000} value={buffer.hashtags}
            onChange={event => setBuffer({ ...buffer, hashtags: event.target.value })} />
        </div>
      </SchedulePlanningDialog>}
      {autosave.recovery}
      {dirty && <Button onClick={autosave.save} disabled={!autosave.ready}>{pending ? "Сохраняем…" : autosave.error ? "Повторить" : "Сохранить сейчас"}</Button>}
        {autosave.error && <p className="form-error" role="alert">{autosave.error}</p>}
        {autosave.warning && <p className="form-error" role="alert">{autosave.warning}</p>}
        {feedback && <p className={feedback.error ? "form-error" : "editor-feedback"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {initial && <PublicationControl key={index} userId={userId} itemId={itemId} primary={primary} label={label} deferredAvailable={deferredAvailable}
        platform={platform.key} format={format} today={today} entry={entry}
        onChange={next => {
          if (next.status === "published") setPublishedHere(true);
          setEntries(rows => rows.length ? rows.map((row, i) => i === index ? next : row) : [next]);
        }}
        disabled={pending || dirty || removing} onReturning={setReturning}
        onRemove={archived || returning || autosave.state === "recover" ? undefined : () => {
          setRemoveError("");
          removeDialog.current?.showModal();
        }} />}
      {archived ? <p className={styles.help}>У площадки есть опубликованные выпуски в архиве.</p> : (
          <dialog ref={removeDialog} className="idea-dialog removal-dialog"
            aria-labelledby={`${key}-remove-title`} aria-describedby={`${key}-remove-description`}
            onCancel={(event) => { if (deleting.current) event.preventDefault(); }}>
            <div className="dialog-heading"><h2 id={`${key}-remove-title`}>Удалить площадку?</h2></div>
            <p id={`${key}-remove-description`}>
              {`Версия для «${platform.label}», её текст, хештеги и неопубликованные выпуски будут удалены из материала, резерва и графика.`}
            </p>
            {removeError && <p className="form-error" role="alert">{removeError}</p>}
            <div className="form-actions">
              <Button variant="ghost" disabled={removing} onClick={() => removeDialog.current?.close()}>Отмена</Button>
              <Button variant="outline" className="border-destructive text-destructive" disabled={removing} onClick={remove}>
                {removing ? "Удаляем…" : "Удалить площадку"}
              </Button>
            </div>
          </dialog>
      )}
    </article>
  );
}

export function MaterialEditor({ userId, material, platforms, variants, publications, deferredAvailable, publishedPlatforms, today, openPlatform, packageTitle, packageFolder, ideaTitle, ideaNote, videoOutput, videoPreviewAsset }: {
  userId: string; material: StudioItem; platforms: Platform[]; variants: StudioVariant[];
  publications: Publication[]; deferredAvailable: boolean; publishedPlatforms: string[]; today: string; openPlatform?: string;
  packageTitle?: string; packageFolder?: string; ideaTitle?: string; ideaNote?: string;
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
  const platformPicker = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState(openPlatform ? "publications" : "material");
  const [panel, setPanel] = useState<"title" | "add" | "full" | "preview" | null>(null);
  const [buffer, setBuffer] = useState("");
  const [slidesDialog, setSlidesDialog] = useState<{ replacing?: string }>();
  const [copyMessage, setCopyMessage] = useState("");
  const FormatIcon = { article: FileText, video: Clapperboard, carousel: GalleryHorizontalEnd, post: SquarePen }[material.format];
  const busy = useRef(false);

  const byPlatform = new Map(variants.filter(({ platform_key }) => !removedPlatforms.has(platform_key))
    .map((variant) => [variant.platform_key, variant]));
  for (const variant of added) byPlatform.set(variant.platform_key, variant);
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
    setPanel(null);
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
  useLeaveWarning(waiting || all.includes("failed") || retry ||
    (panel === "title" && buffer !== draft.title) || (panel === "full" && buffer !== draft.text));
  const summary = failed ? "Не всё сохранено. Проверьте поля материала и площадки."
    : waiting ? "Сохраняем…" : retry || missing.length || all.includes("recover") ? "Есть локальные черновики" : "Сохранено";

  const count = visiblePlatforms.length;
  const heading = { post: "Основной текст", article: "Текст статьи", carousel: "Карусель", video: "Видеоролик" }[material.format];
  const publicationIssue = !!addError || missing.length > 0 || Object.values(states).some(state => state === "failed" || state === "recover");

  return (
    <div className={styles.editor}>
      <div className={styles.row}>
        <Link className={styles.back} href="/studio"><ArrowLeft size={18} />Материалы</Link>
        <div className={styles.row}>
          <p className={failed ? "form-error" : styles.saved} role="status">
            {summary === "Сохранено" && <CheckCheck size={16} />}{summary}
          </p>
          {autosave.dirty && <Button variant="outline" size="sm" onClick={autosave.save} disabled={!autosave.ready}>
            {autosave.error ? "Повторить" : "Сохранить сейчас"}
          </Button>}
        </div>
      </div>
      <header className={styles.header}>
        <h1><button type="button" title="Изменить название" onClick={() => { setBuffer(draft.title); setPanel("title"); }}>
          {draft.title || "Введите название"} <Pencil size={18} />
        </button></h1>
        <div className={styles.meta}>
          <span><FormatIcon size={16} />{formats[material.format]}</span>
          {packageTitle && <span><Layers3 size={16} />{packageTitle}</span>}
        </div>
        <select aria-label="Готовность материала" className={styles.select} id="edit-readiness"
          value={pendingStatus ?? saved.status} disabled={pending} onChange={event => void changeReadiness(event.target.value as Readiness)}>
          <option value="draft">Черновик</option>
          <option value="ready">Готово</option>
        </select>
      </header>
      {statusError && <p className="form-error" role="alert">{statusError}</p>}
      {autosave.recovery}
      {autosave.error && <p className="form-error" role="alert">{autosave.error}</p>}
      {autosave.warning && <p className="form-error" role="alert">{autosave.warning}</p>}
      <div className={styles.tabs}>
        <button type="button" aria-pressed={tab === "material"} onClick={() => setTab("material")}>Материал</button>
        <button type="button" aria-pressed={tab === "publications"} onClick={() => setTab("publications")}>
          Публикации <span className={styles.count}>{count}</span>{publicationIssue && " · Проверьте"}
        </button>
      </div>
      <div className={styles.layout} data-tab={tab}>
        <div className={styles.material}>
          <section className={styles.writer} aria-labelledby="edit-material">
            <div className={styles.row}>
              <h2 id="edit-material">{heading}</h2>
              {material.format === "carousel" && <Button variant="outline" disabled={(draft.slides?.length ?? 0) >= maxCarouselSlides}
                onClick={() => setSlidesDialog({})}><Plus size={16} />Добавить слайды</Button>}
              {material.format === "video" && <Link className={styles.back} href={`/studio/${material.id}/montage`}><Clapperboard size={18} />Монтаж</Link>}
              {material.format === "post" && <div className="flex">
                <IconButton label="Копировать основной текст" icon={Copy} variant="ghost" disabled={!draft.text}
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(draft.text); setCopyMessage("Скопировано"); }
                    catch { setCopyMessage("Не удалось скопировать текст"); }
                  }} />
                <IconButton label="Развернуть текст" icon={Maximize2} variant="ghost"
                  onClick={() => { setBuffer(draft.text); setPanel("full"); }} />
              </div>}
            </div>
          {material.format === "video" && <MaterialVideoPreview userId={userId} itemId={material.id} output={videoOutput}
            localPath={material.local_video_path ?? undefined} asset={videoPreviewAsset} />}
          <div className="idea-form material-fields">
            {material.planning_note && <div>
              <p className="text-sm font-medium">Описание из графика</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{material.planning_note}</p>
            </div>}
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
          </div>
          {material.format === "post" && <>
            <textarea aria-labelledby="edit-material" id="edit-post" className={styles.body} rows={12}
              placeholder="Напишите текст поста…" value={draft.text} maxLength={50000}
              onChange={event => { setCopyMessage(""); setDraft({ ...draft, text: event.target.value }); }} />
            <div className={styles.row}>
              <span className={styles.help} role="status">{copyMessage || draft.text.length + " зн."}</span>
              <Button variant="ghost" size="sm" disabled={!draft.text} onClick={() => setPanel("preview")}><Eye size={16} />Предпросмотр</Button>
            </div>
          </>}
          {material.format === "article" && (
            <ArticleEditor key={articleKey} initial={draft.document ?? documentFromNote("")} onChange={setDocument} saveToFolder={writeArticle} />
          )}
          {slidesDialog && <EditSlidesDialog userId={userId} itemId={material.id} count={draft.slides?.length ?? 0}
            replacing={slidesDialog.replacing} onClose={() => setSlidesDialog(undefined)}
            onApply={slides => {
              setDraft(current => ({
                ...current, slides: slidesDialog.replacing
                  ? (current.slides ?? []).map(slide => slide.id === slidesDialog.replacing ? slides[0] : slide)
                  : [...current.slides ?? [], ...slides],
              }));
              setSlidesDialog(undefined);
            }} />}
          {material.format === "carousel" && draft.slides && (
            <div className="material-slides">
              <p className="muted">Порядок слайдов сохраняется в Studio. Файлы читаются с этого устройства.{" "}
                <Link className="folder-inline-link" href="/settings">Настройки рабочей папки</Link>
              </p>
              <SlideList slides={draft.slides}
                onRemove={draft.slides.length > 1 ? id => {
                  if (window.confirm("Убрать слайд из карусели? Файл останется на устройстве.")) {
                    setDraft(current => ({ ...current, slides: current.slides?.filter(slide => slide.id !== id) ?? null }));
                  }
                } : undefined}
                renderPreview={(slide) => <div className="min-w-0"><StoredSlidePreview userId={userId} itemId={material.id} slide={slide}
                  onRelink={(path) => setDraft((current) => ({
                    ...current, slides: current.slides?.map((entry) => entry.id === slide.id ? { ...entry, relativePath: path } : entry) ?? null,
                  }))} />
                  <Button size="sm" variant="ghost" aria-label={"Заменить " + slide.fileName}
                    onClick={() => setSlidesDialog({ replacing: slide.id })}>Заменить</Button></div>}
                onMove={(index, direction) => setDraft((current) => ({
                  ...current, slides: current.slides ? changeSlideOrder(current.slides, index, direction) : null,
                }))} />
            </div>
          )}
        </section>
          {ideaTitle && <details className={styles.idea}>
            <summary><Lightbulb size={20} /><span><small>Исходная идея</small>{ideaTitle}</span></summary>
            <p className={styles.preview}>{ideaNote || "У идеи нет заметок."}</p>
          </details>}
        </div>
        <section className={styles.publications} aria-labelledby="platform-versions">
          <div className={styles.platformHeading}>
            <h2 id="platform-versions">Публикации <span className={styles.count}>{count}</span></h2>
            {availablePlatforms.length > 0 && <Button variant="ghost" className="px-2" ref={platformPicker}
              disabled={!!adding} aria-label="Добавить площадку" onClick={() => setPanel("add")}><Plus size={18} />Добавить<span className={styles.mobile}> площадку</span></Button>}
          </div>
          {!count && <p className={styles.platform}>{availablePlatforms.length
            ? "Добавьте площадку, чтобы подготовить текст и выбрать дату публикации."
            : "Нет доступных площадок для этого формата."}</p>}
          {missing.length > 0 && <p className="muted" role="status">
            Чтобы продолжить работу с черновиком, добавьте площадку «{missing.map(accountLabel).join("», «")}».
          </p>}
          {panel === "add" && <SchedulePlanningDialog id="add-platform" title="Добавить площадку" onClose={() => setPanel(null)}>
            <form className="idea-form publication-add" onSubmit={(event) => {
            event.preventDefault();
            void addPlatform(platformToAdd);
          }}>
            <label htmlFor="publication-platform">Площадка</label>
            <div>
              <select disabled={!!adding} id="publication-platform" value={platformToAdd} onChange={(event) => setPlatformToAdd(event.target.value)}>
                <option value="">Выберите площадку</option>
                {availablePlatforms.map((row) => <option value={row.key} key={row.key}>{accountLabel(row)}</option>)}
              </select>
              <Button type="submit" variant="outline" disabled={!!adding || !platformToAdd}>Добавить</Button>
            </div>
          </form>
          </SchedulePlanningDialog>}
          {addError && <p className="form-error" role="alert">{addError}</p>}
          {platformFeedback && <p className="muted mt-2" role="status">{platformFeedback}</p>}
          {visiblePlatforms.map((platform, index) => (
            <VariantEditor writer={writer} report={report} key={platform.key} userId={userId} itemId={material.id}
              platform={platform} format={material.format} initial={adding === platform.key ? undefined : byPlatform.get(platform.key)}
              deferredAvailable={deferredAvailable}
              releases={removedPlatforms.has(platform.key) ? [] : publications.filter(row => row.platform_key === platform.key)}
              mainText={material.format === "post" ? draft.text : undefined} primary={index === 0}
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
      {(panel === "full" || panel === "title") && <SchedulePlanningDialog id="edit-field"
        title={panel === "title" ? "Название материала" : "Основной текст"} onClose={() => setPanel(null)}
        footer={<>
          <Button variant="ghost" onClick={() => setPanel(null)}>Отмена</Button>
          <Button disabled={panel === "title" && !buffer.trim()} onClick={() => {
            setDraft(panel === "title" ? { ...draft, title: buffer.trim() } : { ...draft, text: buffer });
            setPanel(null);
          }}>Применить</Button>
        </>}>
        <div className="idea-form mt-0">
          {panel === "title"
            ? <input aria-label="Название" maxLength={160} value={buffer} onChange={event => setBuffer(event.target.value)} />
            : <textarea aria-label="Основной текст" rows={18} maxLength={50000} value={buffer} onChange={event => setBuffer(event.target.value)} />}
        </div>
      </SchedulePlanningDialog>}
      {panel === "preview" && <SchedulePlanningDialog id="post-preview" title={draft.title} onClose={() => setPanel(null)}>
        <p className={styles.preview}>{draft.text}</p>
      </SchedulePlanningDialog>}
    </div>
  );
}
