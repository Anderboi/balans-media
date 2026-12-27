"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createStudioMaterial } from "@/app/studio/actions";
import type { Idea } from "@/lib/ideas";
import { createItemSchema, formats, type Format } from "@/lib/studio";
import { MaterialSourceInput } from "./studio/material-source-input";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";

export function IdeaMaterialDialog({ idea, user, onClose }: { idea: Idea; user: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const attempt = useRef<{ key: string; id: string }>(null);
  const [format, setFormat] = useState<Format>("article");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const sourceUrl = source.trim() || null;
    const key = JSON.stringify([format, sourceUrl]);
    const id = attempt.current?.key === key ? attempt.current.id : crypto.randomUUID();
    const request = createItemSchema.safeParse({ id, ideaId: idea.id, title: idea.title, format, packageId: null, sourceUrl });
    if (!request.success) {
      setError("Проверьте ссылку или путь к готовому материалу.");
      return;
    }
    attempt.current = { key, id };
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await createStudioMaterial(user, request.data);
      if (result.error) { setError(result.error); return; }
      dialog.current?.close();
      router.push(`/studio/${id}`);
    } catch {
      setError("Не удалось подтвердить создание материала. Попробуйте ещё раз.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <dialog className="idea-dialog" ref={dialog} aria-labelledby="idea-material-title"
    onCancel={(event) => { if (pending.current) event.preventDefault(); }} onClose={onClose}>
    <div className="dialog-heading">
      <h2 id="idea-material-title">Создать материал</h2>
      <IconButton icon={X} variant="ghost" disabled={busy} label="Закрыть" onClick={() => dialog.current?.close()} />
    </div>
    <p className="mt-2 break-words font-medium">{idea.title}</p>
    <form className="idea-form mt-4" onSubmit={create}>
      <fieldset className="grid min-w-0" disabled={busy}>
        <label htmlFor="idea-material-format">Формат</label>
        <select id="idea-material-format" value={format} onChange={(event) => {
          setFormat(event.target.value as Format);
          setError("");
        }}>
          {Object.entries(formats).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
        {(format === "video" || format === "carousel") && <>
          <label htmlFor="idea-material-source">Ссылка или путь {format === "video" && <span>по желанию</span>}</label>
          <MaterialSourceInput id="idea-material-source" value={source} required={format === "carousel"} onChange={setSource} />
        </>}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!busy && <Link className="section-link whitespace-normal" href={`/studio?idea=${idea.id}`}>Другие настройки в Studio</Link>}
      <div className="form-actions flex-wrap">
        <Button variant="ghost" disabled={busy} onClick={() => dialog.current?.close()}>Отмена</Button>
        <Button type="submit" busy={busy}>Создать и открыть</Button>
      </div>
    </form>
  </dialog>;
}
