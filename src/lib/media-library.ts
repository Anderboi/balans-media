import type { SlideSource } from "./carousel-files.ts";
import { imageAccept } from "./studio-import.ts";
import { videoFileAccept } from "./local-video-source.ts";

export const mediaTypes = { image: "Фото", video: "Видео", audio: "Музыка" } as const;
export type MediaKind = keyof typeof mediaTypes;
export type MediaFilter = MediaKind | "all" | "ready";
export const mediaAccept = { image: imageAccept, video: videoFileAccept, audio: ".mp3,.m4a,.aac,.wav" };
export const libraryAccept = Object.values(mediaAccept).join(",");
export type LocalMedia = {
  id: string; userId: string; name: string; title: string; kind: MediaKind; ready: boolean;
  size: number; modified: number; added: number; source: File | FileSystemFileHandle;
};

function extension(name: string) {
  return name.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() ?? "";
}

export function mediaKind(name: string) {
  return (Object.keys(mediaAccept) as MediaKind[]).find((key) => mediaAccept[key].split(",").includes(extension(name)));
}

export function libraryMatches(item: Pick<LocalMedia, "kind" | "ready" | "title" | "name">,
  filter: MediaFilter, search: string, accept = libraryAccept) {
  if (!accept.split(",").includes(extension(item.name))) return false;
  if (filter !== "all" && (filter === "ready" ? !item.ready : item.kind !== filter)) return false;
  const normalize = (value: string) => value.toLowerCase().replaceAll("ё", "е");
  const text = normalize([item.title, item.name, mediaTypes[item.kind], item.ready ? "готовые" : ""].join(" "));
  return normalize(search).trim().split(/\s+/).every((term) => text.includes(term));
}

export function makeLocalMedia(userId: string, { file, handle }: SlideSource, ready = false, title?: string): LocalMedia {
  const kind = mediaKind(file.name);
  if (!kind || !file.size) throw new Error("Файл пуст или его формат не поддерживается.");
  return { userId, id: crypto.randomUUID(), name: file.name, title: title || file.name, kind, ready,
    size: file.size, modified: file.lastModified, added: Date.now(), source: handle ?? file };
}

export async function mediaSource(item: LocalMedia, request = false): Promise<SlideSource> {
  if (item.source instanceof File) return { file: item.source };
  const handle = item.source as FileSystemFileHandle & {
    requestPermission?: (options: { mode: "read" }) => Promise<PermissionState>;
  };
  if (request && handle.requestPermission && await handle.requestPermission({ mode: "read" }) !== "granted") {
    throw new Error("Нет доступа к файлу.");
  }
  const file = await handle.getFile();
  if (!file.size || mediaKind(file.name) !== item.kind) throw new Error("Файл изменился.");
  return { handle, file };
}

const store = "files";

async function transaction<T>(mode: IDBTransactionMode, run: (files: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("balans-local-media", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(store, { keyPath: ["userId", "id"] }).createIndex("user", "userId");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      tx.onabort = () => reject(tx.error);
      try {
        const result = run(tx.objectStore(store));
        tx.oncomplete = () => resolve(result.result);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally { db.close(); }
}

export async function listLocalMedia(userId: string) {
  const items: LocalMedia[] = await transaction("readonly", (files) => files.index("user").getAll(userId));
  return items.sort((a, b) => b.added - a.added || a.title.localeCompare(b.title, "ru"));
}

export function getLocalMedia(userId: string, id: string): Promise<LocalMedia | undefined> {
  return transaction("readonly", (files) => files.get([userId, id]));
}

export function saveLocalMedia(items: LocalMedia[]) {
  if (!items.length) throw new Error("Нет подходящих файлов.");
  return transaction("readwrite", (files) => {
    for (const item of items.slice(1)) files.put(item);
    return files.put(items[0]);
  });
}

export function forgetLocalMedia(userId: string, id: string) {
  return transaction("readwrite", (files) => files.delete([userId, id]));
}
