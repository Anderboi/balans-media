"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { savePublication } from "@/app/studio/publication-actions";
import { Button } from "@/components/ui/button";
import { displayDate, httpsLinkSchema, isPastPublicationDate, type Publication } from "@/lib/publications";

type Mode = "plan" | "publish";

export function PublicationControl({ userId, itemId, platform, today, entry, onChange }: {
  userId: string; itemId: string; platform: string; today: string; entry?: Publication;
  onChange: (entry: Publication) => void;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [date, setDate] = useState("");
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<string | null>(null);
  const prefix = `publication-${platform}`;
  const publishedLink = httpsLinkSchema.safeParse(entry?.published_url);

  function open(next: Mode) {
    setError("");
    const planned = entry?.status === "scheduled" ? entry.scheduled_on : null;
    setDate(next === "publish" ? today : planned && !isPastPublicationDate(planned, today) ? planned : "");
    setUrl("");
    setMode(next);
  }

  async function submit(kind: Mode, day: string | null) {
    if (pending) return;
    const active = entry && entry.status !== "published" ? entry : null;
    const id = active?.id ?? attempt.current ?? crypto.randomUUID();
    attempt.current = id;
    setPending(true);
    setError("");
    try {
      const result = await savePublication(userId, { kind, id, itemId, platformKey: platform, revision: active?.revision ?? null, date: day, url });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      onChange(result.data);
      attempt.current = null;
      setMode(null);
    } catch {
      setError("Не удалось сохранить выпуск. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode && date) void submit(mode, date);
  }

  const actualDate = entry?.published_on ? displayDate(entry.published_on, { day: "numeric", month: "long", year: "numeric" }) : "";
  const plannedDate = entry?.scheduled_on ? displayDate(entry.scheduled_on, { day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <div className="publication-control">
      {entry?.status === "published" && (
        <p className="publication-state" role="status">
          Опубликовано {actualDate}{" "}
          {publishedLink.success && <a className="folder-inline-link" href={publishedLink.data} target="_blank" rel="noreferrer">Открыть пост</a>}
        </p>
      )}
      {entry?.status === "scheduled" && (
        <p className="publication-state" role="status">В графике на {plannedDate}{" "}
          <Link className="folder-inline-link" href={`/schedule?week=${entry.scheduled_on}`}>Открыть неделю</Link>
        </p>
      )}
      {entry?.status === "reserve" && (
        <p className="publication-state" role="status"><Link className="folder-inline-link" href="/schedule#schedule-reserve">В резерве</Link></p>
      )}
      <div className="studio-actions">
        <Button variant="outline" disabled={pending} onClick={() => open("plan")}>
          {entry?.status === "published" ? "Запланировать снова" : entry ? "Изменить план" : "Запланировать"}
        </Button>
        {entry?.status !== "published" && (
          <Button variant="ghost" disabled={pending} onClick={() => open("publish")}>Отметить опубликованным</Button>
        )}
        {entry?.status === "published" && <Link className="section-link" href="/archive">В архив</Link>}
      </div>
      {mode && (
        <form className="idea-form publication-form" onSubmit={handleSubmit}>
          <label htmlFor={`${prefix}-date`}>{mode === "plan" ? "Дата в графике" : "Фактическая дата"}</label>
          <input id={`${prefix}-date`} type="date" required value={date} disabled={pending}
            min={mode === "plan" ? today : undefined} max={mode === "publish" ? today : undefined}
            onChange={(event) => setDate(event.target.value)} />
          {mode === "publish" && (
            <>
              <label htmlFor={`${prefix}-url`}>Ссылка на опубликованный пост</label>
              <input id={`${prefix}-url`} type="url" required maxLength={2048} placeholder="https://"
                value={url} disabled={pending} onChange={(event) => setUrl(event.target.value)} />
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <Button variant="ghost" disabled={pending} onClick={() => setMode(null)}>Отмена</Button>
            {mode === "plan" && <Button variant="outline" disabled={pending} onClick={() => submit("plan", null)}>В резерв</Button>}
            <Button type="submit" disabled={pending || !date}>{pending ? "Сохраняем…" : "Сохранить"}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
