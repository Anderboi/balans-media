import type { SourceProblem } from "./source-recovery";
import { readSlideFile, storeSlideSources, type SlideSource } from "../carousel-files";
import { openRootFile, relativeFilePath, resolveMediaRoot } from "../media-root";
import type { VideoAsset } from "./model";

export type AssetRole = "scenes" | "images" | "narration" | "music" | "sfx";
const images = { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/webp": [".webp"] };
const videos = { "video/mp4": [".mp4", ".m4v"], "video/webm": [".webm"] };
const audios = { "audio/wav": [".wav"], "audio/mpeg": [".mp3"], "audio/mp4": [".m4a"], "audio/aac": [".aac"] };

export function videoAccept(role: AssetRole) {
  return Object.values(fileTypes(role)).flat().join(",");
}

function fileTypes(role: AssetRole) {
  if (role === "scenes") return { ...images, ...videos };
  return role === "images" ? images : audios;
}

type PickerWindow = Window & { showOpenFilePicker?: (args: {
  multiple: boolean; excludeAcceptAllOption: boolean; types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle[]> };

export function hasVideoPicker() {
  return Boolean((window as PickerWindow).showOpenFilePicker);
}

export async function pickVideoSources(role: AssetRole, multiple: boolean) {
  const handles = await (window as PickerWindow).showOpenFilePicker?.({
    multiple, excludeAcceptAllOption: true, types: [{ description: "Исходники",
      accept: fileTypes(role) }],
  });
  return Promise.all((handles ?? []).map(async (handle) => ({ handle, file: await handle.getFile() })));
}

function fileMetadata(file: File, kind: "video" | "audio") {
  return new Promise<Pick<VideoAsset, "durationMs" | "dimensions">>((resolve, reject) => {
    const media = document.createElement(kind);
    const url = URL.createObjectURL(file);
    function finish() {
      window.clearTimeout(timeout);
      media.onloadedmetadata = null;
      media.onerror = null;
      media.removeAttribute("src");
      URL.revokeObjectURL(url);
    }
    function failed() {
      finish();
      reject(new Error("Не удалось прочитать длительность файла " + file.name));
    }
    const timeout = window.setTimeout(failed, 10000);
    media.preload = "metadata";
    media.onloadedmetadata = () => {
      const duration = Math.round(media.duration * 1000);
      if (!Number.isFinite(duration) || duration < 1 || duration > 86_400_000) return failed();
      const dimensions = media instanceof HTMLVideoElement && media.videoWidth && media.videoHeight
        ? { width: media.videoWidth, height: media.videoHeight } : undefined;
      finish();
      resolve({ durationMs: duration, dimensions });
    };
    media.onerror = failed;
    media.src = url;
  });
}

async function imageMetadata(file: File): Promise<Pick<VideoAsset, "durationMs" | "dimensions">> {
  try {
    const bitmap = await createImageBitmap(file);
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return { durationMs: null, dimensions };
  } catch {
    return { durationMs: null };
  }
}

export async function inspectVideoAsset(file: File, role: AssetRole): Promise<VideoAsset> {
  const extension = file.name.match(/\.[^.]+$/)?.[0].toLowerCase();
  if (!file.size || !extension || !videoAccept(role).split(",").includes(extension)) {
    throw new Error("Неподдерживаемый файл " + file.name);
  }
  const kind = role === "music" || role === "narration" || role === "sfx" ? "audio"
    : Object.values(images).flat().includes(extension) ? "image" : "video";
  return {
    id: crypto.randomUUID(), name: file.name, kind,
    ...(kind === "image" ? await imageMetadata(file) : await fileMetadata(file, kind)),
  };
}

export async function importVideoAssets(userId: string, itemId: string, role: AssetRole, inputs: SlideSource[]) {
  const root = await resolveMediaRoot(userId, "read").catch(() => null);
  const entries = await Promise.all(inputs.map(async (source) => {
    const asset = await inspectVideoAsset(source.file, role);
    if (root && source.handle) asset.relativePath = await relativeFilePath(root, source.handle);
    return { asset, source };
  }));
  const localEntries = entries.filter(({ asset }) => !asset.relativePath);
  if (localEntries.length) {
    await storeSlideSources(userId, itemId, localEntries.map(({ asset, source }) => ({ id: asset.id, source: { file: source.file } })));
  }
  // Keep a local copy even when the working folder is available. Permission to the
  // folder can be lost after a reload, while the user expects the uploaded file to stay.
  const folderEntries = entries.filter(({ asset }) => asset.relativePath);
  if (folderEntries.length) {
    await storeSlideSources(userId, itemId, folderEntries.map(({ asset, source }) => ({ id: asset.id, source: { file: source.file } })))
      .catch(() => undefined);
  }
  return entries;
}

export async function replaceVideoAsset(userId: string, itemId: string, original: VideoAsset, file: File) {
  const asset = await inspectVideoAsset(file, original.kind === "audio" ? "music" : "scenes");
  if (asset.kind !== original.kind || (asset.kind !== "audio" && !asset.dimensions)) {
    throw new Error("Выберите исправный файл того же типа, что и «" + original.name + "».");
  }
  // Keep every scene/slot reference but do not reopen a stale folder path on reload.
  await storeSlideSources(userId, itemId, [{ id: original.id, source: { file } }]);
  return { ...asset, id: original.id };
}

async function readable(file: File) {
  if (!file.size) throw new Error("Empty source");
  await file.slice(0, 1).arrayBuffer();
  return file;
}

export async function restoreVideoAssets(userId: string, itemId: string, assets: VideoAsset[],
  diagnose?: (issues: Record<string, SourceProblem>) => void) {
  const root = assets.some((asset) => asset.relativePath) ? await resolveMediaRoot(userId, "read").catch(() => null) : null;
  const found: Record<string, File> = {};
  const problems: Record<string, SourceProblem> = {};
  await Promise.all(assets.map(async ({ id, relativePath }) => {
    let issue: SourceProblem = relativePath ? "folder" : "copy";
    if (root && relativePath) {
      try {
        found[id] = await readable(await openRootFile(root, relativePath));
        return;
      } catch (error) {
        issue = error instanceof DOMException && error.name === "NotFoundError" ? "path" : "unreadable";
      }
    }
    try {
      const file = await readSlideFile(userId, itemId, id);
      if (file) {
        issue = "unreadable";
        found[id] = await readable(file);
        return;
      }
    } catch { if (issue !== "unreadable") issue = "storage"; }
    problems[id] = issue;
  }));
  diagnose?.(problems);
  return found;
}
