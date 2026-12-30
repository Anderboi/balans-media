"use client";

import Image from "next/image";
import { ArrowDown, ArrowUp, Images, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { pickSlideFiles, readSlideFile, storeSlideSources, supportsSlidePicker, type SlideSource } from "@/lib/carousel-files";
import { openRootFile, relativeFilePath, resolveMediaRoot } from "@/lib/media-root";
import { MediaPicker } from "@/components/media-library";
import { imageAccept, isSlideFile } from "@/lib/studio-import";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { maxCarouselSlides, type CarouselSlide } from "@/lib/studio";

export function SlideFilePicker({ label, multiple, disabled, onFiles, onError }: {
  label: string; multiple?: boolean; disabled?: boolean;
  onFiles: (files: SlideSource[]) => void | Promise<void>; onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [fallback, setFallback] = useState(false);
  const [choosing, setChoosing] = useState(false);

  async function pick() {
    if (fallback || !supportsSlidePicker()) {
      input.current?.click();
      return;
    }
    setChoosing(true);
    try {
      const slides = await pickSlideFiles(Boolean(multiple));
      if (slides.length) await onFiles(slides);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setFallback(true);
        onError("Выбор через файловую систему недоступен. Нажмите кнопку ещё раз, чтобы выбрать файлы через браузер.");
      }
    } finally {
      setChoosing(false);
    }
  }

  return (
    <>
      <input ref={input} hidden type="file" accept={imageAccept} multiple={multiple}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [], (file) => ({ file }));
          event.target.value = "";
          if (files.length) void onFiles(files);
        }} />
      <Button variant="outline" disabled={disabled || choosing} onClick={pick}>{label}</Button>
    </>
  );
}

export function SlideThumbnail({ file }: { file?: File }) {
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) setPreview({ file, url }); });
    return () => { cancelled = true; URL.revokeObjectURL(url); };
  }, [file]);

  return preview && preview.file === file ? (
    <Image className="slide-thumbnail" unoptimized src={preview.url} alt="" width={288} height={216} />
  ) : <span className="slide-thumbnail slide-unavailable"><Images size={23} aria-hidden="true" /></span>;
}

export function SlideList({ slides, renderPreview, onMove, onRemove, disabled }: {
  slides: CarouselSlide[];
  renderPreview: (slide: CarouselSlide) => ReactNode;
  onMove: (position: number, direction: -1 | 1) => void;
  onRemove?: (id: string) => void;
  disabled?: boolean;
}) {
  if (!slides.length) return null;
  return (
    <ol className="slide-list" aria-label="Порядок слайдов">
      {slides.map((slide, index) => (
        <li key={slide.id}>
          {renderPreview(slide)}
          <div className="slide-caption">
            <strong>Слайд {index + 1}</strong>
            <span>{slide.fileName}</span>
            <div className="slide-actions" role="group" aria-label={`Порядок слайда ${index + 1}`}>
              <Button variant="ghost" aria-label={`Слайд ${index + 1} выше`} disabled={disabled || index === 0}
                onClick={() => onMove(index, -1)}><ArrowUp size={17} /></Button>
              <Button variant="ghost" aria-label={`Слайд ${index + 1} ниже`} disabled={disabled || index === slides.length - 1}
                onClick={() => onMove(index, 1)}><ArrowDown size={17} /></Button>
              {onRemove && <Button variant="ghost" aria-label={`Убрать слайд ${index + 1}`} disabled={disabled}
                onClick={() => onRemove(slide.id)}><X size={17} /></Button>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function StoredSlidePreview({ userId, itemId, slide, onRelink }: {
  userId: string; itemId: string; slide: CarouselSlide; onRelink?: (path: string) => void;
}) {
  const [file, setFile] = useState<File>();
  const [state, setState] = useState<"loading" | "available" | "unavailable">("loading");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounting = true;
    async function load() {
      if (slide.relativePath) {
        const root = await resolveMediaRoot(userId, "read").catch(() => null);
        const related = root ? await openRootFile(root, slide.relativePath).catch(() => undefined) : undefined;
        if (related) return related;
      }
      return readSlideFile(userId, itemId, slide.id);
    }
    void load().then((source) => {
      if (!mounting) return;
      setFile(source);
      setState(source ? "available" : "unavailable");
    }).catch(() => { if (mounting) setState("unavailable"); });
    return () => { mounting = false; };
  }, [userId, itemId, slide.id, slide.relativePath]);

  async function relink(sources: SlideSource[]) {
    const source = sources[0];
    if (!source || !isSlideFile(source.file)) {
      setMessage("Выберите непустой файл JPG, PNG или WebP.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const root = source.handle ? await resolveMediaRoot(userId, "read").catch(() => null) : null;
      const path = root && source.handle ? await relativeFilePath(root, source.handle) : undefined;
      await storeSlideSources(userId, itemId, [{ id: slide.id, source }]);
      if (path && slide.relativePath !== path) onRelink?.(path);
      setFile(source.file);
      setState("available");
    } catch {
      setMessage("Браузер не сохранил связь с файлом.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="slide-media">
      <SlideThumbnail file={file} />
      {state === "loading" && <p className="muted">Загружаем слайд…</p>}
      {state === "unavailable" && (
        <><p className="muted">{slide.relativePath ? "Файл не найден в рабочей папке." : "Файл недоступен на этом устройстве."}</p>
          <SlideFilePicker label="Подключить файл" disabled={saving} onFiles={relink} onError={setMessage} />
          <MediaPicker userId={userId} accept={imageAccept} disabled={saving} onChoose={relink} /></>
      )}
      {message && <p className="form-error" role="alert">{message}</p>}
    </div>
  );
}

export function EditSlidesDialog({ itemId, userId, count, replacing, onClose, onApply }: {
  itemId: string; userId: string; count: number; replacing?: string;
  onClose: () => void; onApply: (slides: CarouselSlide[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function choose(sources: SlideSource[]) {
    if (busy || !sources.length) return;
    if (sources.some(({ file }) => !isSlideFile(file) || file.name.length > 255)) {
      setError("Выберите непустые изображения JPG, PNG или WebP с именами до 255 символов.");
      return;
    }
    if ((replacing && sources.length !== 1) || (!replacing && count + sources.length > maxCarouselSlides)) {
      setError(replacing ? "Выберите одно изображение." : `В карусели может быть до ${maxCarouselSlides} слайдов.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const root = sources.some(source => source.handle) ? await resolveMediaRoot(userId, "read").catch(() => null) : null;
      // Fresh IDs keep the previous version readable until the autosave succeeds.
      const files = sources.map(source => ({ id: crypto.randomUUID(), source }));
      const slides = await Promise.all(files.map(async ({ id, source }) => ({
        id, fileName: source.file.name,
        relativePath: root && source.handle ? await relativeFilePath(root, source.handle) ?? undefined : undefined,
      })));
      await storeSlideSources(userId, itemId, files);
      onApply(slides);
    } catch {
      setError("Браузер не сохранил файлы. Проверьте свободное место и повторите.");
    } finally { setBusy(false); }
  }

  return <SchedulePlanningDialog id="edit-slides" title={replacing ? "Заменить слайд" : "Добавить слайды"}
    description="Файлы остаются на устройстве. Для изображений из рабочей папки сохраняется относительный путь."
    busy={busy} onClose={onClose}>
    <div className="studio-actions">
      <SlideFilePicker label="Выбрать на устройстве" multiple={!replacing} onError={setError} disabled={busy} onFiles={choose} />
      <MediaPicker userId={userId} accept={imageAccept} multiple={!replacing} disabled={busy} onChoose={choose} />
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
  </SchedulePlanningDialog>;
}
