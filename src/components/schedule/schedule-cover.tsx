"use client";

import Image from "next/image";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { readSlideFile } from "@/lib/carousel-files";
import { openRootFile, resolveMediaRoot } from "@/lib/media-root";
import type { PublicationEntry } from "@/lib/publications";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleEntryCategory } from "./schedule-content-category";

export type CoverSource = { paths: string[]; localId?: string };
const CoverContext = createContext<{ userId: string; sources: Record<string, CoverSource> } | null>(null);

export function ScheduleCovers({ userId, sources, children }: {
  userId: string; sources: Record<string, CoverSource>; children: ReactNode;
}) {
  return <CoverContext.Provider value={{ userId, sources }}>{children}</CoverContext.Provider>;
}

async function loadCover(userId: string, item: string, video: boolean, source?: CoverSource) {
  if (video) {
    const custom = await readSlideFile(userId, item, "video-cover").catch(() => undefined);
    if (custom) return custom;
  }
  if (source?.paths.length) {
    const root = await resolveMediaRoot(userId, "read").catch(() => null);
    if (root) for (const path of source.paths) {
      const file = await openRootFile(root, path).catch(() => undefined);
      if (file) return file;
    }
  }
  return source?.localId ? readSlideFile(userId, item, source.localId) : undefined;
}

export function ScheduleCover({ entry, className, children }: {
  entry: PublicationEntry; className?: string; children?: ReactNode;
}) {
  return <MaterialCover item={entry.item_id} video={entry.material.format === "video"} className={className}>
    {children ?? <ScheduleCategoryIcon category={scheduleEntryCategory(entry)} className={className} />}
  </MaterialCover>;
}

export function MaterialCover({ item, video, className, children }: {
  item: string; video: boolean; className?: string; children: ReactNode;
}) {
  const context = useContext(CoverContext);
  const userId = context?.userId;
  const source = context?.sources[item];
  const host = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState<{ item: string; url: string; movie: boolean }>();
  useEffect(() => {
    if (!userId || !host.current || (!video && !source)) return;
    let disposed = false;
    let url: string | undefined;
    const observer = new IntersectionObserver(([visible]) => {
      if (!visible.isIntersecting) return;
      observer.disconnect();
      void loadCover(userId, item, video, source).then((file) => {
        if (!file || disposed) return;
        url = URL.createObjectURL(file);
        setPreview({ item, url, movie: file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name) });
      }).catch(() => undefined);
    }, { rootMargin: "160px" });
    observer.observe(host.current);
    return () => {
      disposed = true;
      observer.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [userId, item, video, source]);
  return <span ref={host} className="inline-flex shrink-0" aria-hidden="true">
    {preview?.item !== item ? children : <span className={"schedule-cover " + (className ?? "size-10")}>
      {preview.movie ? <video muted playsInline preload="metadata" src={preview.url + "#t=0.1"} onError={() => setPreview(undefined)} />
        : <Image unoptimized width={80} height={80} alt="" src={preview.url} onError={() => setPreview(undefined)} />}
    </span>}
  </span>;
}
