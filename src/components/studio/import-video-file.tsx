"use client";

import { useRef, useState } from "react";
import { MediaPicker } from "@/components/media-library";
import { Button } from "@/components/ui/button";
import { localVideoExtension, videoFileAccept, videoFileTypes } from "@/lib/local-video-source";
import { WorkspaceFolderControl, type WorkspaceFolderState } from "./workspace-folder";

export type SelectedVideo = { id: string; file: File; handle?: FileSystemFileHandle };
type VideoPickerWindow = Window & {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    excludeAcceptAllOption: boolean;
    types: { description: string; accept: typeof videoFileTypes }[];
  }) => Promise<FileSystemFileHandle[]>;
};

export function ImportVideoFile({ userId, folder, video, onSelect, onError }: {
  userId: string;
  folder: WorkspaceFolderState;
  video?: SelectedVideo;
  onSelect: (video: SelectedVideo) => void;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [fallback, setFallback] = useState(false);

  function select(file: File, handle?: FileSystemFileHandle) {
    if (file.size === 0 || !localVideoExtension(file.name)) {
      onError("Выберите непустой файл MP4, M4V, MOV или WebM.");
      return;
    }
    onSelect({ id: crypto.randomUUID(), file, handle });
  }

  async function pick() {
    const picker = window as VideoPickerWindow;
    if (fallback || !picker.showOpenFilePicker) {
      input.current?.click();
      return;
    }
    setChoosing(true);
    try {
      const [handle] = await picker.showOpenFilePicker({
        multiple: false, excludeAcceptAllOption: true, types: [{ description: "Видео", accept: videoFileTypes }],
      });
      if (handle) select(await handle.getFile(), handle);
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setFallback(true);
        onError("Нажмите «Выбрать видео» ещё раз, чтобы открыть обычный выбор файла.");
      }
    } finally {
      setChoosing(false);
    }
  }

  return <div className="mt-3 grid gap-2">
    <WorkspaceFolderControl folder={folder} />
    <p className="muted">Видео из рабочей папки подключается по пути. Файл из другой папки копируется в рабочую папку.</p>
    <input ref={input} type="file" hidden accept={videoFileAccept} aria-label="Файл видео" onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (file) select(file);
    }} />
    <Button variant="outline" className="justify-self-start" disabled={choosing || folder.busy} onClick={() => void pick()}>
      {video ? "Выбрать другое видео" : "Выбрать видео"}
    </Button>
    <MediaPicker userId={userId} accept={videoFileAccept} disabled={choosing || folder.busy}
      onChoose={([source]) => select(source.file, source.handle)} />
    {video && <p className="break-all text-sm" role="status">{video.file.name}</p>}
  </div>;
}
