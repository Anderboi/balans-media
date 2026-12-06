export type LocalDraftKind = "montage" | "template";

export type LocalDraftIdentity = {
  userId: string;
  workspaceId?: string | null;
  kind: LocalDraftKind;
  id: string;
};

export type LocalDraft<T> = {
  revision: number;
  savedAt: number;
  data: T;
};

const dbName = "balans-video-drafts";
const storeName = "drafts";

export function localDraftKey(identity: LocalDraftIdentity) {
  return [identity.userId, identity.workspaceId ?? "personal", identity.kind, identity.id].join(":");
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readLocalDraft<T>(identity: LocalDraftIdentity): Promise<LocalDraft<T> | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  const db = await database();
  try {
    const value = await new Promise<LocalDraft<T> | undefined>((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(localDraftKey(identity));
      request.onsuccess = () => resolve(request.result as LocalDraft<T> | undefined);
      request.onerror = () => reject(request.error);
    });
    return value;
  } finally {
    db.close();
  }
}

export async function writeLocalDraft<T>(identity: LocalDraftIdentity, revision: number, data: T): Promise<void> {
  if (typeof indexedDB === "undefined") throw new Error("Локальное хранилище недоступно.");
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Не удалось сохранить локальный черновик."));
      transaction.objectStore(storeName).put({ revision, savedAt: Date.now(), data }, localDraftKey(identity));
    });
  } finally {
    db.close();
  }
}

export async function removeLocalDraft(identity: LocalDraftIdentity): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Не удалось удалить локальный черновик."));
      transaction.objectStore(storeName).delete(localDraftKey(identity));
    });
  } finally {
    db.close();
  }
}
