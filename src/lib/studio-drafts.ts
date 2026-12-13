export type Backup<T> = { key: string; revision: number; time: number; value: T; raw: string };

export function draftPrefix(user: string, item: string, part: string) {
  return "balans:editor:1:" + JSON.stringify([user, item, part]) + ":";
}

// A tab owns only its own copy. Never clear a newer edit made by another tab.
export function forgetBackup(storage: Storage, record: Pick<Backup<unknown>, "key" | "raw">) {
  if (storage.getItem(record.key) === record.raw) storage.removeItem(record.key);
}

export function readBackups<T>(storage: Storage, prefix: string, server: T): Backup<T>[] {
  const copies: Backup<T>[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const raw = storage.getItem(key);
    if (!raw) continue;
    const { revision, time, value } = JSON.parse(raw);
    if (!Number.isInteger(revision) || !Number.isFinite(time) || !value ||
        Object.keys(server as object).some((field) => !(field in value))) throw new Error("Invalid draft");
    if (JSON.stringify(server) !== JSON.stringify(value)) copies.push({ key, raw, revision, time, value });
  }
  return copies.sort((a, b) => b.time - a.time);
}

// Plain text lets an author compare or copy their work before restoring.
export function draftPreview(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  if (Array.isArray(value)) return value.map(draftPreview).filter(Boolean).join("\n");
  const row = value as Record<string, unknown>;
  if (Array.isArray(row.content)) return row.content.map(draftPreview).join(row.type === "doc" ? "\n" : "");
  return [row.title, row.text, row.hashtags, row.sourceUrl, row.fileName,
    draftPreview(row.document), draftPreview(row.slides)].filter((field) => typeof field === "string" && field).join("\n");
}
