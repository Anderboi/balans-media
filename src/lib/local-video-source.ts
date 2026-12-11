import { relativeSegments } from "./file-layout.ts";

export const videoFileTypes = {
  "video/mp4": [".mp4", ".m4v"],
  "video/quicktime": [".mov"],
  "video/webm": [".webm"],
};

export const videoFileAccept = Object.values(videoFileTypes).flat().join(",");

export function localVideoExtension(name: string) {
  const extension = name.match(/\.[^.]+$/)?.[0].toLowerCase();
  return extension && videoFileAccept.split(",").includes(extension) ? extension : undefined;
}

export function isLocalVideoPath(path: string) {
  const segments = relativeSegments(path);
  return segments !== null && Boolean(localVideoExtension(segments.at(-1) ?? ""));
}
