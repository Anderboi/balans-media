"use client";

import { ChevronLeft, ChevronRight, ImageOff, Images, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getLocalMedia, type LocalMedia } from "@/lib/media-library";
import { MediaPreview } from "./media-library";
import { IconButton } from "./ui/icon-button";

function Reference({ user, id, pending, large }: { user: string; id: string; pending?: LocalMedia; large?: boolean }) {
  const [source, setSource] = useState<LocalMedia | null>();
  useEffect(() => {
    if (pending) return;
    let live = true;
    getLocalMedia(user, id).then((media) => {
      if (live) setSource(media ?? null);
    }).catch(() => { if (live) setSource(null); });
    return () => { live = false; };
  }, [id, pending, user]);
  const item = pending ?? source;
  return item ? <MediaPreview item={item} large={large} /> :
    <span className="media-preview idea-missing">{item === null && <><ImageOff aria-hidden size={21} />
      {large ? "Файл недоступен в медиатеке этого браузера. В редакторе идеи можно выбрать другой." : "Нет файла"}</>}</span>;
}

export function IdeaReferences({ user, ids, pending, detach, disabled }: {
  user: string; ids: string[]; pending?: LocalMedia[]; detach?: (id: string) => void; disabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number>();
  const selected = index === undefined ? undefined : ids[index];
  function move(step: number) {
    setIndex((current) => ((current ?? 0) + ids.length + step) % ids.length);
  }
  if (!ids.length) return null;
  return <div className={detach ? "idea-thumbs" : "idea-cover"}>
    {(detach ? ids : ids.slice(0, 1)).map((id, i) => <div className="idea-thumb" key={id}>
      <button type="button" aria-label={"Открыть референс " + (i + 1)} disabled={disabled}
        onClick={() => { setIndex(i); dialog.current?.showModal(); }}>
        <Reference id={id} user={user} pending={pending?.find((item) => item.id === id)} />
        {!detach && ids.length > 1 && <span className="idea-photo-count"><Images size={14} strokeWidth={1.75} aria-hidden />{ids.length}</span>}
      </button>
      {detach && <IconButton label={"Открепить референс " + (i + 1)} disabled={disabled} icon={X} onClick={() => detach(id)} />}
    </div>)}
    <dialog className="idea-dialog media-detail" ref={dialog} aria-label="Референсы идеи" onClose={() => setIndex(undefined)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") move(-1);
        if (e.key === "ArrowRight") move(1);
      }}>
      <header className="flex items-center justify-between">
        <strong>Референс {(index ?? 0) + 1} из {ids.length}</strong>
        <div className="flex">
          {ids.length > 1 && <>
            <IconButton variant="ghost" icon={ChevronLeft} label="Предыдущий" onClick={() => move(-1)} />
            <IconButton variant="ghost" icon={ChevronRight} label="Следующий" onClick={() => move(1)} />
          </>}
          <IconButton variant="ghost" icon={X} label="Закрыть просмотр" onClick={() => dialog.current?.close()} />
        </div>
      </header>
      {selected && <Reference key={selected} large id={selected} user={user} pending={pending?.find((item) => item.id === selected)} />}
    </dialog>
  </div>;
}
