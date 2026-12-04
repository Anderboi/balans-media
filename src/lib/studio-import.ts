export const imageTypes = {
  "image/jpeg": [".jpeg", ".jpg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export const imageAccept = Object.values(imageTypes).flat().join(",");
const imageExtensions = new Set(Object.values(imageTypes).flat());

export function isSlideFile(file: Pick<File, "name" | "type" | "size">) {
  const extension = file.name.match(/\.[^.]+$/)?.[0]?.toLowerCase();
  return Boolean(extension && imageExtensions.has(extension) && file.size > 0 &&
    (!file.type || Object.hasOwn(imageTypes, file.type.toLowerCase())));
}

export function changeSlideOrder<T>(slides: T[], position: number, direction: -1 | 1) {
  const destination = position + direction;
  if (!Number.isInteger(position) || position < 0 || position >= slides.length ||
    destination < 0 || destination >= slides.length) return slides;
  const next = [...slides];
  [next[position], next[destination]] = [next[destination], next[position]];
  return next;
}

export function readImportText(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  const text = new TextDecoder(encoding, { fatal: true }).decode(buffer);
  if (text.includes("\0")) throw new Error("Текстовый файл содержит двоичные данные.");
  return text.replace(/\r\n?/g, "\n");
}
