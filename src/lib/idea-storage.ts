import { changeStoredIdea, prependIdea, type Idea, type IdeaInput } from "./ideas";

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

async function updateIdeas(change: (raw: string | null) => string) {
  function write() {
    const storage = window.localStorage;
    storage.setItem(key, change(storage.getItem(key)));
  }

  if (navigator.locks) {
    await navigator.locks.request(key, write);
  } else {
    write();
  }
  window.dispatchEvent(new Event(changed));
}

export function saveIdea(input: IdeaInput) {
  return updateIdeas((raw) => prependIdea(raw, input, crypto.randomUUID(), new Date()));
}

export function changeLocalIdea(previous: Idea, input: IdeaInput | null) {
  return updateIdeas((raw) => changeStoredIdea(raw, previous, input));
}
