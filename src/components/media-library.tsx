"use client";

import Image from "next/image";
import Link from "next/link";
import { Check, CircleCheck, Film, FolderOpen, ImageOff, Images, Music2, Play, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { SlideSource } from "@/lib/carousel-files";
import {
  forgetLocalMedia, libraryAccept, libraryMatches, listLocalMedia, makeLocalMedia, mediaAccept, mediaKind,
  mediaSource, mediaTypes, saveLocalMedia, type LocalMedia, type MediaFilter, type MediaKind,
} from "@/lib/media-library";

const filters = { all: "Все", ...mediaTypes, ready: "Готовые" };
const icons = { image: Images, video: Film, audio: Music2 };
const sizeLabel = (size: number) => size >= 1048576 ? (size / 1048576).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " МБ"
  : Math.ceil(size / 1024) + " КБ";

export function MediaPreview({ item, large = false }: { item: LocalMedia; large?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!ref.current || (!large && item.kind === "audio")) return;
    let src = "";
    let closed = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void mediaSource(item).then(({ file }) => {
        if (!closed) {
          setFailed(false);
          src = URL.createObjectURL(file);
          setUrl(src);
        }
      }).catch(() => { if (!closed) setFailed(true); });
    }, { rootMargin: "120px" });
    observer.observe(ref.current);
    return () => { closed = true; observer.disconnect(); if (src) URL.revokeObjectURL(src); };
  }, [item, large]);
  const Icon = failed ? ImageOff : icons[item.kind];
  return <span ref={ref} className={large ? "media-preview media-large" : "media-preview"} data-kind={item.kind}>
    {failed || !url ? <Icon aria-hidden size={32} /> : item.kind === "image" ?
      <Image draggable={false} unoptimized src={url} alt="" width={640} height={480} onError={() => setFailed(true)} /> :
      item.kind === "video" ? <video playsInline muted={!large} preload="metadata" src={url + "#t=0.01"}
        controls={large} onError={() => setFailed(true)} /> :
      <audio controls src={url} onError={() => setFailed(true)} />}
    {failed && <span className="text-xs">Нет превью</span>}
    {!large && item.kind === "video" && !failed && <Play className="media-play" size={24} aria-hidden />}
  </span>;
}

function Details({ item, close, update }: {
  item: LocalMedia; close: () => void; update: (item: LocalMedia, remove: boolean) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch { setError("Не удалось выполнить действие. Проверьте доступ к файлу и хранилищу браузера."); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="idea-dialog media-detail" aria-labelledby="media-name" onClose={close}>
    <header className="flex items-center justify-between gap-3">
      <h2 id="media-name" className="min-w-0 break-all font-medium">{item.title}</h2>
      <IconButton icon={X} label="Закрыть" variant="ghost" onClick={close} />
    </header>
    <MediaPreview key={version} item={item} large />
    <p className="muted my-3 break-all text-sm">{mediaTypes[item.kind]} · {sizeLabel(item.size)} · {item.source instanceof File ? "Копия в браузере" : "Ссылка на файл"}
      {item.title !== item.name && " · " + item.name}</p>
    {confirm ? <>
      <p>Убрать из медиатеки? Оригинал и файлы в проектах Studio сохранятся.</p>
      <div className="mt-3 flex gap-2"><Button variant="outline" disabled={busy} onClick={() => setConfirm(false)}>Отмена</Button>
        <Button disabled={busy} onClick={() => void act(() => update(item, true))}>Убрать из медиатеки</Button></div>
    </> : <>
      {item.kind === "audio" && <p className="mb-3 text-sm">В монтаже откройте выбор музыки или звука и выберите этот файл в медиатеке.</p>}
      <div className="flex flex-wrap gap-2">
        {item.kind !== "audio" && <Link className={buttonVariants()} href={`/studio?media=${item.id}`}>
          {item.kind === "video" ? "Импортировать в Studio" : "Создать карусель"}</Link>}
        <Button variant="outline" disabled={busy} onClick={() => void act(() => update({ ...item, ready: !item.ready }, false))}>
          <CircleCheck size={16} />{item.ready ? "Снять отметку готовности" : "Отметить готовым"}</Button>
        {!(item.source instanceof File) && <Button variant="ghost" disabled={busy} onClick={() => void act(async () => {
          const { file } = await mediaSource(item, true);
          await update({ ...item, size: file.size, modified: file.lastModified }, false);
          setVersion((n) => n + 1);
        })}>Обновить доступ</Button>}
        <IconButton icon={Trash2} variant="destructive" label="Убрать из медиатеки" disabled={busy} onClick={() => setConfirm(true)} />
      </div>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </dialog>;
}

type Picker = {
  accept: string; multiple?: boolean; onChoose: (sources: SlideSource[], items: LocalMedia[]) => void;
  onComputer?: () => void; close: () => void;
};

export function MediaLibrary({ userId, picker }: { userId: string; picker?: Picker }) {
  const [items, setItems] = useState<LocalMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [active, setActive] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const fallback = useRef(false);
  const accept = picker?.accept ?? libraryAccept;
  const detail = items.find((item) => item.id === active);
  const eligible = items.filter((item) => libraryMatches(item, "all", "", accept));
  const visible = eligible.filter((item) => libraryMatches(item, filter, search, accept));
  useEffect(() => {
    let live = true;
    listLocalMedia(userId).then((result) => { if (live) setItems(result); })
      .catch(() => { if (live) setError("Не удалось открыть хранилище браузера."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [userId]);

  async function update(item: LocalMedia, remove: boolean) {
    if (remove) await forgetLocalMedia(userId, item.id);
    else await saveLocalMedia([item]);
    setItems((rows) => remove ? rows.filter((row) => row.id !== item.id) : rows.map((row) => row.id === item.id ? item : row));
    if (remove) setActive(undefined);
  }

  async function add(sources: SlideSource[]) {
    if (!sources.length || busy || loading) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const rows = sources.filter(({ file }) => file.size && mediaKind(file.name))
        .map((source) => makeLocalMedia(userId, source, filter === "ready"));
      if (!rows.length) { setError("Выберите непустые фото, видео или аудиофайлы поддерживаемых форматов."); return; }
      try { await saveLocalMedia(rows); }
      catch (error) {
        if (!(error instanceof DOMException && error.name === "DataCloneError")) throw error;
        for (const row of rows) row.source = (await mediaSource(row)).file;
        await saveLocalMedia(rows);
      }
      setItems((current) => [...rows, ...current]);
      if (filter !== "ready" && rows.some((row) => row.kind !== filter)) setFilter("all");
      setSearch("");
      setNotice("Добавлено · " + rows.length + (sources.length > rows.length ? " · Пропущено пустых или неподдерживаемых файлов · " + (sources.length - rows.length) : ""));
    } catch { setError("Не удалось сохранить файлы. Проверьте свободное место и доступ к хранилищу браузера."); }
    finally { setBusy(false); }
  }

  async function chooseFiles() {
    const browser = window as Window & { showOpenFilePicker?: (options: { multiple: boolean }) => Promise<FileSystemFileHandle[]> };
    if (fallback.current || !browser.showOpenFilePicker) { input.current?.click(); return; }
    try {
      const handles = await browser.showOpenFilePicker({ multiple: true });
      await add(await Promise.all(handles.map(async (handle) => ({ file: await handle.getFile(), handle }))));
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      fallback.current = true;
      setError("Нажмите «Добавить файлы» ещё раз для обычного выбора файлов.");
    }
  }

  async function confirmSelection() {
    if (!picker || busy || !selected.length) return;
    setBusy(true);
    try {
      const chosen = selected.map((id) => items.find((item) => item.id === id)!);
      const sources = await Promise.all(chosen.map((item) => mediaSource(item, true)));
      picker.onChoose(sources, chosen);
      picker.close();
    } catch { setError("Файл недоступен. Проверьте разрешения или добавьте его заново."); }
    finally { setBusy(false); }
  }

  const [dragging, setDragging] = useState(false);
  const addDroppedFiles = useEffectEvent((files: FileList) => {
    void add(Array.from(files, (file) => ({ file })));
  });

  // Cover the entire page, including whitespace below the last row and the sidebar.
  useEffect(() => {
    if (picker) return;
    let expiry: number | undefined;
    const blocked = busy || loading || Boolean(active);
    function clear() {
      window.clearTimeout(expiry);
      setDragging(false);
    }
    function drag(event: DragEvent) {
      const data = event.dataTransfer;
      if (!data?.types.includes("Files")) return;
      event.preventDefault();
      if (event.type === "drop") {
        clear();
        if (!blocked) addDroppedFiles(data.files);
        return;
      }
      // Some external drags are cancelled without a final dragleave or dragend.
      window.clearTimeout(expiry);
      expiry = window.setTimeout(clear, 1500);
      data.dropEffect = blocked ? "none" : "copy";
      setDragging(!blocked);
    }
    function leave(event: DragEvent) {
      if (!event.relatedTarget) clear();
    }
    window.addEventListener("dragenter", drag, true);
    window.addEventListener("dragover", drag, true);
    window.addEventListener("drop", drag, true);
    window.addEventListener("dragleave", leave, true);
    window.addEventListener("dragend", clear);
    window.addEventListener("blur", clear);
    return () => {
      window.clearTimeout(expiry);
      window.removeEventListener("dragenter", drag, true);
      window.removeEventListener("dragover", drag, true);
      window.removeEventListener("drop", drag, true);
      window.removeEventListener("dragleave", leave, true);
      window.removeEventListener("dragend", clear);
      window.removeEventListener("blur", clear);
    };
  }, [picker, active, busy, loading]);

  return <div className="media-library">
    {dragging && <div className="media-drop-overlay" role="status">
      <Upload size={40} aria-hidden />
      <strong>Отпустите файлы в любом месте окна</strong>
      <span>{filter === "ready" ? "Добавим в «Готовые»" : "Добавим в медиатеку"} и сохраним копию в браузере</span>
    </div>}
    <div className="media-tools">
      <label><Search size={17} aria-hidden /><input type="search" placeholder="Найти файл" aria-label="Поиск по медиатеке"
        value={search} onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
      {!picker ? <>
        <input ref={input} type="file" hidden multiple accept={libraryAccept} aria-label="Файлы для медиатеки"
          onChange={(event) => {
            const sources = Array.from(event.currentTarget.files ?? [], (file) => ({ file }));
            event.currentTarget.value = "";
            void add(sources);
          }} />
        <Button disabled={busy || loading} onClick={() => void chooseFiles()}><Plus size={17} />Добавить файлы</Button>
      </> : picker.onComputer && <Button variant="outline" disabled={busy} onClick={() => {
        picker.close(); picker.onComputer?.();
      }}><FolderOpen size={17} />С компьютера</Button>}
    </div>
    <div className="media-filters" role="group" aria-label="Тип файлов">
      {(Object.keys(filters) as MediaFilter[]).filter((key) => key === "ready" || key === "all" ||
        mediaAccept[key as MediaKind].split(",").some((ext) => accept.split(",").includes(ext))).map((key) =>
        <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
          {filters[key]} <span>{eligible.filter((item) => libraryMatches(item, key, "", accept)).length}</span>
        </button>)}
    </div>
    {!picker && <div className="media-drop-hint">
      <Upload size={20} aria-hidden />
      <div><strong>Перетащите файлы в любое место окна</strong>
        <p>Копии сохранятся в этом браузере.{filter === "ready" && " Добавленные файлы получат отметку «Готово»."}</p>
      </div>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <p className="muted text-sm" role="status">{loading ? "Открываем медиатеку…" : search.trim() ? "Найдено · " + visible.length : notice}</p>
    {!loading && !visible.length && <div className="media-empty">
      <Images size={36} aria-hidden />
      <h3>{search.trim() ? "Ничего не найдено" : "Здесь пока нет файлов"}</h3>
      <p>{search.trim() ? "Попробуйте другое название или фильтр." : picker ? "В медиатеке нет подходящих файлов. Можно выбрать их с устройства."
        : "Нажмите «Добавить файлы», чтобы выбрать фото, видео или музыку."}</p>
      {!picker && <small>JPG, PNG, WebP · MP4, MOV, WebM, M4V · MP3, WAV, AAC, M4A</small>}
    </div>}
    <div className="media-grid">
      {visible.map((item) => {
        const order = selected.indexOf(item.id);
        return <button type="button" key={item.id} className="media-tile" disabled={busy} title={item.title}
          aria-pressed={picker ? order >= 0 : undefined} onClick={() => {
            setError("");
            if (!picker) { setActive(item.id); return; }
            setSelected((current) => current.includes(item.id) ? current.filter((id) => id !== item.id)
              : picker.multiple ? [...current, item.id] : [item.id]);
          }}>
          <MediaPreview key={item.modified} item={item} />
          {order >= 0 ? <span className="media-badge">{picker?.multiple ? order + 1 : <Check size={15} />}</span>
            : item.ready && <span className="media-badge">Готово</span>}
          <strong>{item.title}</strong>
          <small>{item.name.split(".").at(-1)?.toUpperCase()} · {sizeLabel(item.size)}</small>
        </button>;
      })}
    </div>
    {picker && <footer className="media-picker-footer">
      {selected.length > 0 && <Button variant="ghost" disabled={busy} onClick={() => setSelected([])}>Сбросить</Button>}
      <Button disabled={!selected.length || busy} onClick={() => void confirmSelection()}>Использовать{selected.length > 0 && " · " + selected.length}</Button>
    </footer>}
    {detail && <Details item={detail} close={() => setActive(undefined)} update={update} />}
  </div>;
}

export function MediaDialog({ userId, ...picker }: Picker & { userId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="idea-dialog media-dialog" aria-label="Медиатека" onClose={picker.close}>
    <header className="flex items-center justify-between gap-2">
      <h2 className="font-serif text-2xl">Медиатека</h2>
      <IconButton label="Закрыть" icon={X} variant="ghost" onClick={picker.close} />
    </header>
    <MediaLibrary userId={userId} picker={picker} />
  </dialog>;
}

export function MediaPicker({ disabled, ...props }: Omit<Picker, "close"> & { userId: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="outline" disabled={disabled} onClick={() => setOpen(true)}><Images size={16} />Из медиатеки</Button>
    {open && <MediaDialog {...props} close={() => setOpen(false)} />}
  </>;
}
