import { Film } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MediaPicker } from "@/components/media-library";
import { mediaAccept } from "@/lib/media-library";
import { Button } from "@/components/ui/button";
import { readSlideFile, removeSlideSource, storeSlideSources } from "@/lib/carousel-files";
import { openRootFile, resolveMediaRoot } from "@/lib/media-root";
import { restoreVideoAssets } from "@/lib/video/browser-assets";
import type { VideoAsset } from "@/lib/video/model";

const coverKey = "video-cover";

export function MaterialVideoPreview({ userId, itemId, output, localPath, asset }: {
  userId: string; itemId: string; output?: string; localPath?: string; asset?: VideoAsset;
}) {
  const [automatic, setAutomatic] = useState<File>();
  const [cover, setCover] = useState<File>();
  const [url, setUrl] = useState<string>();
  const [badUrl, setBadUrl] = useState<string>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const shown = cover ?? automatic;

  useEffect(() => {
    let live = true;
    void Promise.allSettled([
      readSlideFile(userId, itemId, coverKey),
      (async () => {
        if (output || localPath) {
          const root = await resolveMediaRoot(userId, "read").catch(() => null);
          if (root) {
            for (const path of [output, localPath]) {
              if (!path) continue;
              const file = await openRootFile(root, path).catch(() => undefined);
              if (file) return file;
            }
          }
        }
        return asset ? (await restoreVideoAssets(userId, itemId, [asset]))[asset.id] : undefined;
      })(),
    ]).then(([saved, source]) => {
      if (!live) return;
      setCover(saved.status === "fulfilled" ? saved.value : undefined);
      setAutomatic(source.status === "fulfilled" ? source.value : undefined);
      setPending(false);
    });
    return () => { live = false; };
  }, [userId, itemId, output, localPath, asset]);

  useEffect(() => {
    const next = shown ? URL.createObjectURL(shown) : undefined;
    let live = true;
    queueMicrotask(() => { if (live) setUrl(next); });
    return () => { live = false; if (next) URL.revokeObjectURL(next); };
  }, [shown]);

  async function setPreview(file?: File) {
    setPending(true);
    setError("");
    try {
      if (file) {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10_000_000) {
          throw new Error("Выберите JPG, PNG или WebP размером до 10 МБ.");
        }
        const image = await createImageBitmap(file).catch(() => { throw new Error("Не удалось открыть изображение."); });
        image.close();
        await storeSlideSources(userId, itemId, [{ id: coverKey, source: { file } }]);
      } else await removeSlideSource(userId, itemId, coverKey);
      setCover(file);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить превью.");
    } finally { setPending(false); }
  }

  return <div className="material-video-preview">
    <div className="material-video-frame">
      {!url || badUrl === url ? <Film aria-hidden="true" size={30} /> : shown?.type.startsWith("image/")
        ? <Image src={url} alt="Превью видео" fill sizes="128px" unoptimized onError={() => setBadUrl(url)} />
        : <video src={`${url}#t=0.001`} aria-label="Предпросмотр видео" preload="metadata" controls playsInline onError={() => setBadUrl(url)} />}
    </div>
    <div>
      <h3>Превью видео</h3>
      {localPath && <p className="muted break-all">Файл в рабочей папке · {localPath}</p>}
      <p className="muted">{cover ? "Картинка хранится в этом браузере." : pending ? "Читаем видео…"
        : url && badUrl !== url ? "Кадр из локального материала."
          : localPath && !url ? <>Проверьте, что файл на месте и доступ к папке открыт.{" "}
            <Link className="folder-inline-link" href="/settings">Настройки папки</Link></>
            : localPath ? "Браузер не смог воспроизвести видео." : "Добавьте картинку или подключите папку с видео."}</p>
      <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void setPreview(file);
      }} />
      <div className="studio-actions">
        <Button variant="outline" disabled={pending} onClick={() => input.current?.click()}>{cover ? "Заменить картинку" : "Загрузить картинку"}</Button>
        <MediaPicker userId={userId} accept={mediaAccept.image} disabled={pending} onChoose={([source]) => void setPreview(source.file)} />
        {cover && <Button variant="ghost" disabled={pending} onClick={() => void setPreview()}>Убрать картинку</Button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </div>;
}
