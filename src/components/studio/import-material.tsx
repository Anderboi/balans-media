"use client";

import { MaterialSourceInput } from "./material-source-input";

import { accountLabel, offered } from "@/lib/workspace-settings";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { importStudioMaterial } from "@/app/studio/actions";
import { SlideFilePicker, SlideList, SlideThumbnail } from "@/components/studio/carousel-files";
import { MediaPicker } from "@/components/media-library";
import { getLocalMedia, mediaAccept, mediaSource } from "@/lib/media-library";
import { Button } from "@/components/ui/button";
import { storeSlideSources, type SlideSource } from "@/lib/carousel-files";
import { driveLinkSchema } from "@/lib/drive-link";
import { contentPath, folderName, slideFileName } from "@/lib/file-layout";
import { ensurePackageFolders, relativeFilePath, resolveMediaRoot, saveRootFile, type MediaDirectory } from "@/lib/media-root";
import { changeSlideOrder, isSlideFile, readImportText } from "@/lib/studio-import";
import { publicationMethodsForFormat, type PublicationMethod } from "@/lib/publication-methods";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { formats, maxCarouselSlides, maxImportTextLength, studioPackageFolder, type CarouselSlide, type ImportFormat, type Platform, type Readiness, type StudioPackage } from "@/lib/studio";
import { DrivePicker } from "@/components/studio/drive-picker";
import { ImportVideoFile, type SelectedVideo } from "./import-video-file";
import { useWorkspaceFolder } from "./workspace-folder";
import { isLocalVideoPath, localVideoExtension } from "@/lib/local-video-source";
import { materialSourceSchema } from "@/lib/material-source";

type PreparedSlide = CarouselSlide & { source: SlideSource };
type ImportAttempt = { key: string; id: string; root?: MediaDirectory; copies: Map<string, string> };

export function ImportMaterial({ userId, mediaId, videosOnly, packages, idea, platforms, onClose }: {
  videosOnly: boolean;
  mediaId?: string;
  userId: string; packages: StudioPackage[]; idea: { id: string; title: string } | null; platforms: Platform[]; onClose: () => void;
}) {
  const router = useRouter();
  const [format, setFormat] = useState<ImportFormat>(videosOnly ? "video" : "article");
  const [source, setSource] = useState<"local" | "drive">("local");
  const [driveUrl, setDriveUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [video, setVideo] = useState<SelectedVideo>();
  const videoFolder = useWorkspaceFolder(userId);
  const copiedVideo = useRef<{ selectionId: string; packageFolder: string | null; root: MediaDirectory; path: string }>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);
  const [methods, setMethods] = useState<Record<string, PublicationMethod | undefined>>({});
  const [title, setTitle] = useState(idea?.title ?? "");
  const [text, setText] = useState("");
  const [markdown, setMarkdown] = useState(false);
  const [status, setStatus] = useState<Readiness>("ready");
  const [packageId, setPackageId] = useState("");
  const [slides, setSlides] = useState<PreparedSlide[]>([]);
  const [rootAvailable, setRootAvailable] = useState<boolean>();
  const [copyToRoot, setCopyToRoot] = useState(false);
  const [reading, setReading] = useState(Boolean(mediaId));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  const attempted = useRef<ImportAttempt | null>(null);
  const byId = new Map(slides.map((slide) => [slide.id, slide.source.file]));
  const fromDrive = (format === "article" || format === "carousel") && source === "drive";
  const fromVideoLink = format === "video" && source === "drive";
  const hasSource = format === "video"
    ? (fromVideoLink ? Boolean(videoUrl.trim()) : Boolean(video && videoFolder.status === "connected"))
    : fromDrive ? Boolean(driveUrl.trim() && selectedPlatforms.length)
      : format === "carousel" ? slides.length > 0 : Boolean(text.trim());
  const canSubmit = Boolean(title.trim()) && hasSource && selectedPlatforms.every((key) => Boolean(methods[key]));

  useEffect(() => {
    let active = true;
    if (format === "carousel" && !fromDrive) {
      void resolveMediaRoot(userId).then((root) => {
        if (active) setRootAvailable(Boolean(root));
      }).catch(() => { if (active) setRootAvailable(false); });
    }
    return () => { active = false; };
  }, [format, fromDrive, userId]);

  useEffect(() => {
    if (!mediaId) return;
    let live = true;
    void getLocalMedia(userId, mediaId).then(async (item) => {
      if (!item || item.kind === "audio") throw new Error();
      const source = await mediaSource(item);
      if (!live) return;
      if (item.kind === "image" && (!isSlideFile(source.file) || source.file.name.length > 255)) throw new Error();
      setTitle((item.title === item.name ? item.name.replace(/\.[^.]+$/, "") : item.title).slice(0, 160));
      if (item.kind === "video") {
        setFormat("video");
        setVideo({ id: crypto.randomUUID(), ...source });
      } else {
        setFormat("carousel");
        setSlides([{ id: crypto.randomUUID(), fileName: source.file.name, source }]);
      }
    }).catch(() => { if (live) setError("Файл недоступен. Восстановите доступ в медиатеке или выберите файл заново."); })
      .finally(() => { if (live) setReading(false); });
    return () => { live = false; };
  }, [mediaId, userId]);

  async function readFile(file: File | undefined) {
    if (!file) return;
    const suffix = file.name.match(/\.(md|markdown|txt)$/i);
    if (!suffix || file.size === 0 || file.size > 256_000) {
      setError("Выберите непустой .md или .txt размером до 256 КБ.");
      return;
    }
    setReading(true);
    setError("");
    try {
      const next = readImportText(await file.arrayBuffer());
      if (!next.trim() || next.length > maxImportTextLength) {
        setError("Текст должен содержать от 1 до 50 000 символов.");
        return;
      }
      setText(next);
      setMarkdown(suffix[1].toLowerCase() !== "txt");
      setTitle((current) => current || file.name.slice(0, -suffix[0].length).slice(0, 160));
    } catch {
      setError("Не удалось прочитать файл. Сохраните текст в UTF‑8 или вставьте его в поле.");
    } finally {
      setReading(false);
    }
  }

  function addSlides(sources: SlideSource[]) {
    setError("");
    if (sources.some(({ file }) => !isSlideFile(file) || file.name.length > 255)) {
      setError("Выберите непустые изображения JPG, PNG или WebP с именами до 255 символов.");
      return;
    }
    if (slides.length + sources.length > maxCarouselSlides) {
      setError(`Можно добавить до ${maxCarouselSlides} слайдов.`);
      return;
    }
    setSlides([...slides, ...sources.map((source) => ({
      id: crypto.randomUUID(), fileName: source.file.name, source,
    }))]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || reading || !canSubmit) return;
    if (fromDrive && !driveLinkSchema.safeParse(driveUrl).success) {
      setError("Вставьте ссылку Google Диска на файл или папку.");
      return;
    }
    if (fromVideoLink && !materialSourceSchema.safeParse(videoUrl).success) {
      setError("Укажите HTTPS-ссылку или полный путь к видео.");
      return;
    }
    const meta = { title, format, status, packageId: packageId || null, ideaId: idea?.id ?? null, platforms: selectedPlatforms,
      publicationMethods: selectedPlatforms.length
        ? Object.fromEntries(selectedPlatforms.flatMap((key) => methods[key] ? [[key, methods[key]] as const] : []))
        : undefined };
    const input = format === "video" ? (fromVideoLink
      ? { ...meta, sourceUrl: videoUrl.trim() } : { ...meta, localVideoPath: "" })
      : fromDrive ? { ...meta, sourceUrl: driveUrl.trim() }
        : format === "carousel" ? { ...meta, slides: slides.map(({ id, fileName }) => ({ id, fileName })) }
          : { ...meta, text, markdown };
    const key = JSON.stringify([input, format === "carousel" && copyToRoot, "localVideoPath" in input ? video?.id : null]);
    const previous = attempted.current;
    const attempt: ImportAttempt = previous?.key === key
      ? previous : { key, id: crypto.randomUUID(), copies: new Map<string, string>() };
    attempted.current = attempt;
    active.current = true;
    setPending(true);
    setError("");
    try {
      const payload = { ...input, id: attempt.id };
      if ("localVideoPath" in payload && video) {
        try {
          const root = await resolveMediaRoot(userId);
          if (!root) {
            setError("Подключите рабочую папку или восстановите доступ к ней.");
            return;
          }
          const path = video.handle ? await relativeFilePath(root, video.handle) : undefined;
          if (path && isLocalVideoPath(path)) {
            payload.localVideoPath = path;
          } else {
            const pack = packages.find((entry) => entry.id === packageId);
            const packageFolder = pack ? studioPackageFolder(pack) : null;
            const stored = copiedVideo.current;
            if (stored?.selectionId === video.id && stored.packageFolder === packageFolder && await stored.root.isSameEntry(root)) {
              payload.localVideoPath = stored.path;
            } else {
              if (packageFolder) await ensurePackageFolders(root, packageFolder);
              const name = folderName(title, attempt.id, "video") + localVideoExtension(video.file.name);
              const savedPath = await saveRootFile(root, contentPath(packageFolder, "videos"), name, video.file);
              copiedVideo.current = { selectionId: video.id, packageFolder, root, path: savedPath };
              payload.localVideoPath = savedPath;
            }
          }
        } catch {
          setError("Не удалось сохранить видео. Проверьте доступ к файлу и рабочей папке.");
          return;
        }
      }
      if ("slides" in payload) {
        try {
          const root = await resolveMediaRoot(userId, copyToRoot ? "readwrite" : "read")
            .catch((error: unknown) => { if (copyToRoot) throw error; return null; });
          if (copyToRoot && !root) {
            setError("Подключите рабочую папку или восстановите доступ в Настройках.");
            return;
          }
          const pack = packages.find((entry) => entry.id === packageId);
          const packageFolder = pack ? studioPackageFolder(pack) : null;
          const destination = [...contentPath(packageFolder, "carousels"), folderName(title, attempt.id, "karusel")];
          if (root && copyToRoot && packageFolder) await ensurePackageFolders(root, packageFolder);
          if (root && attempt.root && !await attempt.root.isSameEntry(root)) attempt.copies.clear();
          attempt.root = root ?? undefined;
          const local = [];
          const linked: CarouselSlide[] = [];
          for (const slide of slides) {
            const { source, id, fileName } = slide;
            let path = root && source.handle ? await relativeFilePath(root, source.handle) : undefined;
            if (!path && root && copyToRoot) {
              path = attempt.copies.get(id) ?? await saveRootFile(root, destination, slideFileName(fileName, id), source.file);
              attempt.copies.set(id, path);
            }
            if (!path) local.push({ id, source });
            linked.push({ id, fileName, relativePath: path });
          }
          if (local.length) await storeSlideSources(userId, attempt.id, local);
          payload.slides = linked;
        } catch {
          setError("Не удалось сохранить слайды. Проверьте доступ к файлам и рабочей папке.");
          return;
        }
      }
      const result = await importStudioMaterial(userId, payload);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.push(`/studio/${attempt.id}`);
    } catch {
      setError("Не удалось завершить импорт. Повторите попытку.");
    } finally {
      active.current = false;
      setPending(false);
    }
  }

  return (
    <SchedulePlanningDialog id="materials-import" title="Импорт готового материала" busy={pending || reading} onClose={onClose}>
    <form className="idea-form import-material" onSubmit={submit}>
      <fieldset disabled={pending || reading}>
        <label htmlFor="import-format">Формат</label>
        <select id="import-format" value={format} onChange={(event) => {
          setFormat(event.target.value as ImportFormat);
          setSelectedPlatforms([]);
          setMethods({});
          setError("");
        }}>
          {(["article", "post", "carousel", "video"] as const).map((key) => <option key={key} value={key}>{formats[key]}</option>)}
        </select>
        {format !== "post" && <>
          <label htmlFor="import-source">Источник</label>
          <select id="import-source" value={source} onChange={(event) => {
            setSource(event.target.value as typeof source);
            setError("");
          }}>
            <option value="local">С устройства</option>
            <option value="drive">{format === "video" ? "По ссылке или пути" : "Google Диск"}</option>
          </select>
        </>}
        <label htmlFor="import-title">Название</label>
        <input id="import-title" required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} />
        <label htmlFor="import-package">Контент-пакет</label>
        <select id="import-package" value={packageId} onChange={(event) => setPackageId(event.target.value)}>
          <option value="">Самостоятельный материал</option>
          {packages.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
        </select>
        <label htmlFor="import-status">Готовность материала</label>
        <select id="import-status" value={status} onChange={(event) => setStatus(event.target.value as Readiness)}>
          <option value="ready">Готов</option>
          <option value="draft">Черновик</option>
        </select>
        {format === "video" ? (fromVideoLink ? <>
          <label htmlFor="import-video-url">Ссылка или путь к видео</label>
          <MaterialSourceInput id="import-video-url" required value={videoUrl} onChange={setVideoUrl} />
        </> : <ImportVideoFile userId={userId} folder={videoFolder} video={video} onError={setError} onSelect={(selection) => {
          setVideo(selection);
          setTitle((current) => current.trim() ? current : selection.file.name.replace(/\.[^.]+$/, "").slice(0, 160));
          setError("");
        }} />) : fromDrive ? (
          <>
            <label htmlFor="import-drive-url">Ссылка на файл или папку</label>
            <input id="import-drive-url" type="url" placeholder="https://drive.google.com/…" required
              value={driveUrl} maxLength={2048} onChange={(event) => setDriveUrl(event.target.value)} />
            <DrivePicker onPick={(url, name) => {
              setDriveUrl(url);
              setTitle((current) => current || name.slice(0, 160));
              setError("");
            }} onError={setError} />
            <p className="muted">Исходник открывается на Google Диске с вашими правами доступа.</p>
          </>
        ) : format === "carousel" ? (
          <div className="import-slides">
            <p className="muted">Добавьте до {maxCarouselSlides} файлов JPG, PNG или WebP. Слайды из рабочей папки привязываются по их пути.</p>
            <MediaPicker userId={userId} accept={mediaAccept.image} multiple disabled={pending} onChoose={addSlides} />
            <SlideFilePicker label="Добавить слайды" multiple disabled={pending} onFiles={addSlides} onError={setError} />
            {rootAvailable && (
              <label className="import-markdown">
                <input type="checkbox" checked={copyToRoot} onChange={(event) => setCopyToRoot(event.target.checked)} />
                Скопировать остальные слайды в рабочую папку
              </label>
            )}
            {rootAvailable === false && <Link className="section-link folder-setup-link" href="/settings">Подключить рабочую папку</Link>}
            <SlideList slides={slides} renderPreview={(slide) => <SlideThumbnail file={byId.get(slide.id)} />}
              onMove={(index, direction) => setSlides((current) => changeSlideOrder(current, index, direction))}
              onRemove={(id) => setSlides((current) => current.filter((slide) => slide.id !== id))} disabled={pending} />
          </div>
        ) : (
          <>
            <label htmlFor="import-file">Файл .md или .txt</label>
            <input id="import-file" type="file" accept=".md,.markdown,.txt" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void readFile(file);
            }} />
            <label htmlFor="import-text">Текст материала</label>
            <textarea id="import-text" rows={7} required maxLength={maxImportTextLength} value={text}
              onChange={(event) => setText(event.target.value)} />
            {format === "article" && (
              <label className="import-markdown">
                <input type="checkbox" checked={markdown} onChange={(event) => setMarkdown(event.target.checked)} />
                Применить форматирование Markdown
              </label>
            )}
          </>
        )}
        <fieldset className="import-platforms">
          <legend>Площадки для резерва</legend>
          <p className="muted">{fromDrive ? "Выберите хотя бы одну площадку." : "Выберите площадки, если хотите сразу добавить выпуски в резерв."} Выпуски можно назначить на совместимые слоты графика.</p>
          {platforms.filter((row) => offered(row, format)).map((row) => {
            const { key } = row;
            const label = accountLabel(row);
            const checked = selectedPlatforms.includes(key);
            const available = publicationMethodsForFormat(key, format);
            const disabled = available.length === 0;
            return <div key={key} className="mt-1.5">
              <label className="import-markdown">
                <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => {
                  if (event.target.checked) {
                    setSelectedPlatforms((current) => [...current, key]);
                    setMethods((current) => ({ ...current, [key]: available.length === 1 ? available[0].method : undefined }));
                  } else {
                    setSelectedPlatforms((current) => current.filter((item) => item !== key));
                    setMethods((current) => {
                      const next = { ...current };
                      delete next[key];
                      return next;
                    });
                  }
                }} />
                {label}
                {disabled && <span className="muted"> — нет способа для формата «{formats[format]}»</span>}
              </label>
              {checked && available.length > 0 && <div className="ms-6 mt-1 flex flex-wrap items-center gap-2">
                <label htmlFor={`import-method-${key}`} className="text-xs text-muted-foreground">Способ публикации</label>
                <select id={`import-method-${key}`} value={methods[key] ?? ""}
                  onChange={(event) => setMethods((current) => ({ ...current, [key]: event.target.value ? event.target.value as PublicationMethod : undefined }))}>
                  <option value="">Выберите способ</option>
                  {available.map((definition) => <option key={definition.method} value={definition.method}>{definition.label}</option>)}
                </select>
              </div>}
            </div>;
          })}
        </fieldset>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <Button variant="ghost" disabled={pending || reading} onClick={onClose}>Отмена</Button>
        <Button type="submit" disabled={pending || reading || !canSubmit}>
          {pending ? "Импортируем…" : reading ? "Читаем файл…" : selectedPlatforms.length ? "Импортировать в резерв" : "Импортировать"}
        </Button>
      </div>
    </form>
    </SchedulePlanningDialog>
  );
}
