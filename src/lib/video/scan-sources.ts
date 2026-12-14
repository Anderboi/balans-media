import { inspectVideoAsset } from "./browser-assets";
import { matchSource, normalized, type Candidate } from "./source-recovery";
import type { VideoAsset } from "./model";

type Directory = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
type Picker = Window & { showDirectoryPicker?: (options: { mode: "read" }) => Promise<FileSystemDirectoryHandle> };

export function chooseSourceFolder() {
  return (window as Picker).showDirectoryPicker?.({ mode: "read" });
}

export async function scanSources(assets: VideoAsset[], folder: FileSystemDirectoryHandle | File[], signal: AbortSignal) {
  const names = new Set(assets.map(({ name }) => normalized(name)));
  const seen = new Set<string>();
  const unreadable = new Set<string>();
  const candidates: Candidate[] = [];
  let skipped = 0;
  async function inspect(name: string, path: string, read: () => Promise<File>) {
    const key = normalized(name);
    if (!names.has(key)) return;
    seen.add(key);
    try {
      const file = await read();
      const isAudio = assets.some((asset) => normalized(asset.name) === key && asset.kind === "audio");
      const info = await inspectVideoAsset(file, isAudio ? "music" : "scenes");
      if (info.kind === "image" && !info.dimensions) unreadable.add(key);
      else candidates.push({ file, path, info });
    } catch { unreadable.add(key); }
  }

  async function visit(directory: FileSystemDirectoryHandle, path: string) {
    for await (const entry of (directory as Directory).values()) {
      signal.throwIfAborted();
      const next = path + "/" + entry.name;
      if (entry.kind === "file") {
        await inspect(entry.name, next, () => (entry as FileSystemFileHandle).getFile());
      } else {
        try { await visit(entry as FileSystemDirectoryHandle, next); }
        catch { signal.throwIfAborted(); skipped++; }
      }
    }
  }

  if (Array.isArray(folder)) {
    for (const file of folder) {
      signal.throwIfAborted();
      await inspect(file.name, file.webkitRelativePath || file.name, async () => file);
    }
  } else await visit(folder, folder.name);
  signal.throwIfAborted();
  const rows = assets.map((asset) => {
    const { choices, selected } = matchSource(asset, candidates, assets);
    const name = normalized(asset.name);
    const reason = !seen.has(name) ? "Имя не найдено" : unreadable.has(name) ? "Не удалось прочитать файл"
      : "Не совпадают тип, размеры или длительность";
    return { asset, choices, selected, reason };
  });
  return { rows, skipped };
}
