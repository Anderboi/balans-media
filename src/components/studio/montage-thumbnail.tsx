/* eslint-disable @next/next/no-img-element */
import { ImageOff } from "lucide-react";
import type { VideoAsset } from "@/lib/video/model";

export function MontageThumbnail({ src, kind }: { src?: string; kind?: VideoAsset["kind"] }) {
  return <span className="montage-thumbnail" aria-hidden="true">
    {!src ? <ImageOff size={20} /> : kind === "video"
      ? <video src={`${src}#t=0.001`} preload="metadata" muted playsInline />
      : <img src={src} alt="" width={56} height={56} />}
  </span>;
}
