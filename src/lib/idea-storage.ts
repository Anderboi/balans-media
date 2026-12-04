import { prependIdea, type IdeaInput } from "./ideas";

const key = "balans-media.ideas.v1";
const changed = "balans-media:ideas-changed";
export const storageUnavailable = Symbol("storage unavailable");

export function snapshotIdeas() {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return storageUnavailable;
  }
}

export function subscribeIdeas(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === key || event.key === null) onChange();
  }

  window.addEventListener("storage", onStorage);
  window.addEventListener(changed, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changed, onChange);
  };
}

export async function saveIdea(input: IdeaInput) {
  function write() {
    const storage = window.localStorage;
    storage.setItem(key, prependIdea(storage.getItem(key), input, crypto.randomUUID(), new Date()));
  }

  if (navigator.locks) {
    await navigator.locks.request(key, write);
  } else {
    write();
  }
  window.dispatchEvent(new Event(changed));
}
