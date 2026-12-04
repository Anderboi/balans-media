const reserved = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])($|\.)/i;

export const packageDirectories = ["articles", "carousels", "videos", "posts"] as const;
type ContentDirectory = (typeof packageDirectories)[number];

export function isSafeSegment(value: string) {
  return value.length > 0 && value.length <= 255 && value === value.trim() &&
    !value.endsWith(".") && !reserved.test(value) &&
    [...value].every((character) => character.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(character));
}

export function relativeSegments(value: string) {
  const parts = value.split("/");
  if (value.length > 512 || parts.length > 16 || !parts.every(isSafeSegment)) return null;
  return parts;
}

export function folderName(title: string, id: string, fallback = "paket") {
  const slug = [...title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")]
    .slice(0, 32).join("").replace(/^-+|-+$/g, "");
  return (slug || fallback) + "--" + id.replaceAll("-", "").slice(0, 16);
}

export function packagePath(folder: string) {
  return ["pakety", folder];
}

export function contentPath(folder: string | null | undefined, type: ContentDirectory) {
  return folder ? [...packagePath(folder), type] : ["materialy", type];
}

export function slideFileName(fileName: string, id: string) {
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : "slaid";
  const extension = dot > 0 ? fileName.slice(dot).toLowerCase() : "";
  return folderName(base, id, "slaid") + extension;
}
