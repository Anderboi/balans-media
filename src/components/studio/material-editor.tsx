"use client";

import type { JSONContent } from "@tiptap/core";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveStudioMaterial, saveStudioVariant } from "@/app/studio/actions";
import { ArticleEditor } from "@/components/studio/article-editor";
import { SlideList, StoredSlidePreview } from "@/components/studio/carousel-files";
import { PublicationControl } from "@/components/studio/publication-control";
import { MaterialVideoPreview } from "@/components/studio/material-video-preview";
import { Button } from "@/components/ui/button";
import { contentPath, folderName } from "@/lib/file-layout";
import { ensurePackageFolders, resolveMediaRoot, saveRootFile } from "@/lib/media-root";
import { displayDate, httpsLinkSchema, type Publication } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { changeSlideOrder } from "@/lib/studio-import";
import { documentFromNote, formats, type Format, type Platform, type Readiness, type StudioItem, type StudioVariant } from "@/lib/studio";
import { networkMessage } from "@/lib/studio-save";
import type { VideoAsset } from "@/lib/video/model";

function VariantEditor({ userId, itemId, platform, format, initial, publication, today, allowEmpty, expanded }: {
  userId: string; itemId: string; platform: Platform; format: Format; initial?: StudioVariant;
  publication?: Publication; today: string; allowEmpty: boolean; expanded: boolean;
}) {
  const [text, setText] = useState(initial?.text_body ?? "");
  const [hashtags, setHashtags] = useState(initial?.hashtags ?? "");
  const [revision, setRevision] = useState<number | null>(initial?.revision ?? null);
  const [entry, setEntry] = useState(publication);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const key = `variant-${platform.key}`;
  const scheduleLabel = entry?.status === "scheduled" && entry.scheduled_on
    ? `В графике · ${displayDate(entry.scheduled_on, { day: "numeric", month: "short" })}`
    : entry?.status === "published" ? "Опубликовано" : entry?.status === "reserve" ? "В резерве"
      : revision === null ? "Новая" : "Без плана";

  async function save() {
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await saveStudioVariant(userId, { itemId, platform: platform.key, revision, text, hashtags });
      if (result.error) setFeedback({ text: result.error, error: true });
      else {
        setRevision(revision === null ? 0 : revision + 1);
        setFeedback({ text: "Площадка сохранена." });
      }
    } catch {
        setFeedback({ text: "Не удалось сохранить площадку.", error: true });
    } finally {
      setPending(false);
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
      <summary><strong>{entry?.publication_method ? publicationLabel(platform.key, entry.publication_method, platform.label) : platform.label}</strong><span>{scheduleLabel}</span></summary>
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
        {revision === null && <p className="muted">Сохраните площадку, чтобы выбрать дату или добавить в резерв.</p>}
        {feedback && <p className={feedback.error ? "form-error" : "editor-feedback"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </div>
      {revision !== null && <PublicationControl userId={userId} itemId={itemId} platform={platform.key} format={format}
        today={today} entry={entry} onChange={setEntry} />}
    </details>
  );
}

export function MaterialEditor({ userId, material, platforms, variants, publications, today, openPlatform, packageTitle, packageFolder, ideaTitle, videoOutput, videoPreviewAsset }: {
  userId: string; material: StudioItem; platforms: Platform[]; variants: StudioVariant[];
  publications: Publication[]; today: string; openPlatform?: string;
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
  const busy = useRef(false);
  const dirty = saved.draft !== draft;
  const byPlatform = new Map(variants.map((variant) => [variant.platform_key, variant]));
  const entriesByPlatform = new Map(publications.map((entry) => [entry.platform_key, entry]));
  const visiblePlatforms = platforms.filter(({ key }) => byPlatform.has(key) || chosenPlatforms.includes(key));
  const availablePlatforms = platforms.filter(({ key }) => !byPlatform.has(key) && !chosenPlatforms.includes(key));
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
          {material.format === "video" && <MaterialVideoPreview userId={userId} itemId={material.id} output={videoOutput} asset={videoPreviewAsset} />}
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
            {isLinkedFormat && <>
              <label htmlFor="edit-source">{isDriveArticle ? "Ссылка на Google Диск" : "Ссылка на готовый материал"}</label>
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
          <p className="muted publication-intro">Подготовьте текст и хештеги для каждой площадки, затем выберите дату в графике. После выхода добавьте ссылку на опубликованный пост.</p>
          {availablePlatforms.length > 0 && <form className="idea-form publication-add" onSubmit={(event) => {
            event.preventDefault();
            if (!availablePlatforms.some(({ key }) => key === platformToAdd)) return;
            setChosenPlatforms([...chosenPlatforms, platformToAdd]);
            setPlatformToAdd("");
          }}>
            <label htmlFor="publication-platform">Площадка</label>
            <div>
              <select id="publication-platform" value={platformToAdd} onChange={(event) => setPlatformToAdd(event.target.value)}>
                <option value="">Выберите площадку</option>
                {availablePlatforms.map(({ key, label }) => <option value={key} key={key}>{label}</option>)}
              </select>
              <Button type="submit" variant="outline" disabled={!platformToAdd}>Добавить</Button>
            </div>
          </form>}
          {visiblePlatforms.map((platform) => (
            <VariantEditor key={platform.key} userId={userId} itemId={material.id}
              platform={platform} format={material.format} initial={byPlatform.get(platform.key)} publication={entriesByPlatform.get(platform.key)}
              today={today} allowEmpty={isLinkedFormat} expanded={openPlatform === platform.key} />
          ))}
        </section>
      </div>
    </>
  );
}
