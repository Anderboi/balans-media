import type { VideoAsset } from "./model.ts";

export type Candidate = { path: string; file: File; info: VideoAsset };
export type SourceProblem = "folder" | "path" | "copy" | "unreadable" | "storage";
export const problemLabels: Record<SourceProblem, string> = {
  folder: "Нет доступа к рабочей папке и нет доступной копии",
  path: "Файл не найден по сохранённому пути, копия недоступна",
  copy: "В этом браузере нет локальной копии",
  unreadable: "Файл пуст или не читается",
  storage: "Не удалось прочитать локальное хранилище",
};

export function normalized(name: string) {
  return name.normalize("NFC").replaceAll("\\", "/").toLowerCase();
}

export function compatible(expected: VideoAsset, actual: VideoAsset) {
  if (normalized(expected.name) !== normalized(actual.name) || expected.kind !== actual.kind) return false;
  if (actual.kind === "image" && !actual.dimensions) return false;
  if (expected.dimensions && (expected.dimensions.width !== actual.dimensions?.width ||
    expected.dimensions.height !== actual.dimensions?.height)) return false;
  return expected.durationMs === null || (actual.durationMs !== null &&
    Math.abs(expected.durationMs - actual.durationMs) <= 50);
}

export function matchSource(asset: VideoAsset, candidates: Candidate[], missing: VideoAsset[] = [asset]) {
  const choices = candidates.filter(({ info }) => compatible(asset, info));
  const path = asset.relativePath && normalized(asset.relativePath);
  const exact = path ? choices.filter(({ path: name }) =>
    normalized(name) === path || normalized(name).endsWith("/" + path)) : [];
  const unique = choices.length === 1 && !missing.some((other) =>
    other.id !== asset.id && compatible(other, choices[0].info));
  const selected = exact.length === 1 ? exact[0] : unique ? choices[0] : undefined;
  return { choices, selected };
}
