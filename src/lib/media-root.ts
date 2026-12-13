import { isSafeSegment, packageDirectories, packagePath, relativeSegments } from "./file-layout";

type Permissions = { mode: "read" | "readwrite" };
export type MediaDirectory = FileSystemDirectoryHandle & {
  queryPermission?: (options: Permissions) => Promise<PermissionState>;
  requestPermission?: (options: Permissions) => Promise<PermissionState>;
};
type DirectoryPicker = Window & {
  showDirectoryPicker?: (options: { id: string; mode: "readwrite" }) => Promise<MediaDirectory>;
};

const markerName = ".balans-media.json";
const readWrite = { mode: "readwrite" } as const;
const storeName = "roots";

export function supportsMediaRoot() {
  return typeof (window as DirectoryPicker).showDirectoryPicker === "function";
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("balans-media-folders", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readMediaRoot(account: string) {
  const db = await openDatabase();
  try {
    return await new Promise<MediaDirectory | undefined>((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(account);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function rememberMediaRoot(account: string, root: MediaDirectory) {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Не удалось сохранить доступ к папке."));
      transaction.objectStore(storeName).put(root, account);
    });
  } finally {
    db.close();
  }
}

async function optionalFile(folder: FileSystemDirectoryHandle, name: string) {
  try {
    return await folder.getFileHandle(name);
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") return null;
    throw error;
  }
}

async function writeFile(handle: FileSystemFileHandle, content: File | string) {
  const stream = await handle.createWritable();
  try {
    await stream.write(content);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => undefined);
    throw error;
  }
}

async function verifyMarker(root: MediaDirectory, account: string, create = false) {
  const marker = await optionalFile(root, markerName);
  if (!marker && create) {
    const target = await root.getFileHandle(markerName, { create: true });
    await writeFile(target, JSON.stringify({ version: 1, workspace: account }));
    return;
  }
  if (!marker) throw new Error("Подключите рабочую папку заново в Настройках.");

  const file = await marker.getFile();
  if (file.size > 4096) throw new Error("В папке найден неподходящий файл .balans-media.json.");
  const data = JSON.parse(await file.text()) as { version?: unknown; workspace?: unknown } | null;
  if (data?.version !== 1 || data.workspace !== account) {
    throw new Error("Папка связана с другим рабочим пространством. Выберите другую папку.");
  }
}

export async function connectMediaRoot(account: string) {
  const picker = window as DirectoryPicker;
  if (!picker.showDirectoryPicker) throw new Error("Выбор рабочих папок недоступен в этом браузере.");
  const root = await picker.showDirectoryPicker({ id: "balans-media-root", mode: "readwrite" });
  const bind = () => verifyMarker(root, account, true);
  if (navigator.locks) await navigator.locks.request("balans-media-bind-folder", bind);
  else await bind();
  await rememberMediaRoot(account, root);
  return root;
}

export async function requestRootAccess(root: MediaDirectory, account: string) {
  const permission = await root.requestPermission?.(readWrite);
  if (permission && permission !== "granted") throw new Error("Браузер не предоставил доступ к папке.");
  await verifyMarker(root, account);
}

export async function rootPermission(root: MediaDirectory) {
  return (await root.queryPermission?.(readWrite)) ?? "granted";
}

export async function resolveMediaRoot(account: string, mode: Permissions["mode"] = "readwrite") {
  const root = await readMediaRoot(account);
  if (!root) return null;
  if (root.queryPermission && await root.queryPermission({ mode }) !== "granted") return null;
  await verifyMarker(root, account);
  return root;
}

export async function walkDirectory(root: FileSystemDirectoryHandle, segments: string[], create = false) {
  if (!segments.every(isSafeSegment)) throw new Error("Путь содержит недопустимое имя папки.");
  let current = root;
  for (const name of segments) current = await current.getDirectoryHandle(name, { create });
  return current;
}

export async function ensurePackageFolders(root: FileSystemDirectoryHandle, name: string) {
  const base = await walkDirectory(root, packagePath(name), true);
  await Promise.all(packageDirectories.map((type) => base.getDirectoryHandle(type, { create: true })));
}

export async function relativeFilePath(root: FileSystemDirectoryHandle, handle: FileSystemFileHandle) {
  const segments = await root.resolve(handle);
  const path = segments?.join("/");
  return path && relativeSegments(path) ? path : undefined;
}

export async function openRootHandle(root: FileSystemDirectoryHandle, path: string) {
  const segments = relativeSegments(path);
  if (!segments) throw new Error("Некорректный путь к файлу.");
  const folder = await walkDirectory(root, segments.slice(0, -1));
  return folder.getFileHandle(segments[segments.length - 1]);
}

export async function openRootFile(root: FileSystemDirectoryHandle, path: string) {
  return (await openRootHandle(root, path)).getFile();
}

export async function saveRootFile(root: FileSystemDirectoryHandle, segments: string[], name: string, file: File | string) {
  if (!isSafeSegment(name)) throw new Error("Недопустимое имя файла.");
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  const write = async () => {
    const folder = await walkDirectory(root, segments, true);
    for (let attempt = 1; attempt <= 100; attempt++) {
      const candidate = attempt === 1 ? name : stem + "-" + attempt + extension;
      const path = [...segments, candidate].join("/");
      if (!relativeSegments(path)) throw new Error("Путь к файлу слишком длинный.");
      try {
        if (await optionalFile(folder, candidate)) continue;
      } catch (error) {
        if (error instanceof DOMException && error.name === "TypeMismatchError") continue;
        throw error;
      }
      const handle = await folder.getFileHandle(candidate, { create: true });
      if ((await handle.getFile()).size > 0) continue;
      await writeFile(handle, file);
      return path;
    }
    throw new Error("В рабочей папке уже есть слишком много файлов с таким именем.");
  };
  return navigator.locks ? navigator.locks.request("balans-media-write-file", write) : write();
}
