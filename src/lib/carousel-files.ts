import { imageTypes } from "./studio-import";

export type SlideSource = { file: File; handle?: FileSystemFileHandle };
type StoredSlide = { id: string; source: SlideSource };
type FilePicker = Window & {
  showOpenFilePicker?: (options: {
    multiple: boolean; excludeAcceptAllOption: boolean; types: { description: string; accept: typeof imageTypes }[];
  }) => Promise<FileSystemFileHandle[]>;
};

export function supportsSlidePicker() {
  return typeof (window as FilePicker).showOpenFilePicker === "function";
}

export async function pickSlideFiles(multiple: boolean): Promise<SlideSource[]> {
  const picker = window as FilePicker;
  const handles = await picker.showOpenFilePicker?.({
    multiple, excludeAcceptAllOption: true, types: [{ description: "Слайды", accept: imageTypes }],
  });
  return Promise.all((handles ?? []).map(async (handle) => ({ handle, file: await handle.getFile() })));
}

const storeName = "slides";

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("balans-carousel-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function storeSlideSources(userId: string, itemId: string, slides: StoredSlide[]) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Local transaction aborted."));
      const store = transaction.objectStore(storeName);
      try {
        for (const { id, source } of slides) {
          const key = [userId, itemId, id];
          try {
            store.put(source.handle ?? source.file, key);
          } catch (error) {
            if (!(source.handle && error instanceof DOMException && error.name === "DataCloneError")) throw error;
            store.put(source.file, key);
          }
        }
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

export async function readSlideFile(userId: string, itemId: string, slideId: string) {
  const db = await database();
  try {
    const source = await new Promise<File | FileSystemFileHandle | undefined>((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get([userId, itemId, slideId]);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return source instanceof File ? source : await source?.getFile();
  } finally {
    db.close();
  }
}

export async function removeSlideSource(userId: string, itemId: string, sourceId: string) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Local transaction aborted."));
      transaction.objectStore(storeName).delete([userId, itemId, sourceId]);
    });
  } finally { db.close(); }
}

// Keep local media accessible to the new draft without reading file bytes or requesting permissions.
export async function copyLocalSources(user: string, original: string, draft: string) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore(storeName);
      const request = store.openCursor(IDBKeyRange.bound([user, original], [user, original, []], false, true));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        try {
          const key = cursor.key as string[];
          store.add(cursor.value, [user, draft, key[2]]);
          cursor.continue();
        } catch { tx.abort(); }
      };
    });
  } finally { db.close(); }
}
