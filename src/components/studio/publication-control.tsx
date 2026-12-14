"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { savePublication } from "@/app/studio/publication-actions";
import { Button } from "@/components/ui/button";
import { displayDate, httpsLinkSchema, isPastPublicationDate, type Publication } from "@/lib/publications";
import { publicationMethodDefinition, publicationMethodsForFormat, type PublicationMethod } from "@/lib/publication-methods";
import type { Format } from "@/lib/studio";

type Mode = "plan" | "publish" | "method" | "reserve";

export function PublicationControl({ userId, itemId, platform, format, today, entry, onChange, disabled, onReturning, publishOnly }: {
  userId: string; itemId: string; platform: string; format: Format; today: string; entry?: Publication;
  onChange: (entry: Publication) => void;
  disabled?: boolean;
  publishOnly?: boolean;
  onReturning?: (returning: boolean) => void;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [date, setDate] = useState("");
  const [url, setUrl] = useState("");
  const [method, setMethod] = useState<PublicationMethod | null>(entry?.publication_method ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<string | null>(null);
  const saving = useRef(false);
  const controlsDisabled = pending || disabled;
  const prefix = publishOnly ? `missed-${entry?.id}` : `publication-${platform}`;
  const publishedLink = httpsLinkSchema.safeParse(entry?.published_url);
  const compatible = publicationMethodsForFormat(platform, format);
  const active = entry && entry.status !== "published" ? entry : null;
  const currentMethod = entry?.publication_method ?? null;
  const methodLabel = currentMethod ? publicationMethodDefinition(platform, currentMethod)?.label : undefined;
  const choosingMethod = mode === "method" || ((mode === "plan" || mode === "reserve") && !active);

  function open(next: Mode) {
    setError("");
    const planned = entry?.status === "scheduled" ? entry.scheduled_on : null;
    setDate(next === "publish" ? (publishOnly && planned ? planned : today) : planned && !isPastPublicationDate(planned, today) ? planned : "");
    setUrl("");
    setMethod(currentMethod && compatible.some(({ method }) => method === currentMethod)
      ? currentMethod : compatible.length === 1 ? compatible[0].method : null);
    setMode(next);
  }

  async function submit(kind: Mode, day: string | null) {
    if (saving.current || disabled) return;
    if ((kind === "method" || ((kind === "plan" || kind === "reserve") && !active)) && !method) {
      setError("Выберите способ публикации.");
      return;
    }
    if (kind === "method" && !active) return;
    const id = active?.id ?? attempt.current ?? crypto.randomUUID();
    attempt.current = id;
    saving.current = true;
    setPending(true);
    setError("");
    const returning = kind === "plan" && !day && active?.status === "scheduled";
    if (returning) onReturning?.(true);
    try {
      const identity = { id, itemId, platformKey: platform, revision: active?.revision ?? null };
      const input = kind === "method" ? { ...identity, kind, publicationMethod: method }
        : kind === "plan" || kind === "reserve"
          ? { ...identity, kind: "plan", date: kind === "reserve" ? null : day, publicationMethod: active ? undefined : method }
          : { ...identity, kind, date: day, url };
      const result = await savePublication(userId, input);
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
      if (returning) onReturning?.(false);
      saving.current = false;
      setPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "method" || mode === "reserve") void submit(mode, null);
    else if (mode && date) void submit(mode, date);
  }

  const actualDate = entry?.published_on ? displayDate(entry.published_on, { day: "numeric", month: "long", year: "numeric" }) : "";
  const plannedDate = entry?.scheduled_on ? displayDate(entry.scheduled_on, { day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <div className="publication-control" id={prefix}>
      {entry?.status === "published" && (
        <p className="publication-state" role="status">
          Опубликовано {actualDate}{" "}
          {publishedLink.success && <a className="folder-inline-link" href={publishedLink.data} target="_blank" rel="noreferrer">Открыть пост</a>}
        </p>
      )}
      {!publishOnly && entry?.status === "scheduled" && (
        <p className="publication-state" role="status">В графике на {plannedDate}{" "}
          <Link className="folder-inline-link" href={`/schedule?week=${entry.scheduled_on}`}>Открыть неделю</Link>
        </p>
      )}
      {entry?.status === "reserve" && (
        <p className="publication-state" role="status"><Link className="folder-inline-link" href="/schedule#schedule-reserve">В резерве</Link></p>
      )}
      {!publishOnly && active && <div className="mt-2 flex flex-wrap items-center gap-x-2">
        <p className="text-sm">Способ публикации · {methodLabel ?? "не указан"}</p>
        {compatible.length > 0 && <Button variant="ghost" disabled={controlsDisabled}
          onClick={() => open("method")}>
          {methodLabel ? "Изменить способ" : "Выбрать способ"}
        </Button>}
      </div>}
      <div className="studio-actions">
        {!active && compatible.length > 0 && <Button disabled={controlsDisabled} onClick={() => open("reserve")}>
          Добавить в резерв
        </Button>}
        {!publishOnly && <Button variant="outline" disabled={controlsDisabled} onClick={() => open("plan")}>
          {entry?.status === "published" ? "Запланировать снова" : entry ? "Изменить план" : "Запланировать"}
        </Button>}
        {entry?.status !== "published" && (
          <Button variant="ghost" disabled={controlsDisabled} onClick={() => open("publish")}>Отметить опубликованным</Button>
        )}
        {entry?.status === "published" && <Link className="section-link" href="/archive">В архив</Link>}
      </div>
      {mode && (
        <form className="idea-form publication-form" onSubmit={handleSubmit}>
          {(mode === "plan" || mode === "publish") && <>
            <label htmlFor={`${prefix}-date`}>{mode === "plan" ? "Дата в графике" : "Фактическая дата"}</label>
            <input id={`${prefix}-date`} type="date" required value={date} disabled={controlsDisabled}
              min={mode === "plan" ? today : undefined} max={mode === "publish" ? today : undefined}
              onChange={(event) => setDate(event.target.value)} />
          </>}
          {choosingMethod && (
            <>
              <label htmlFor={`${prefix}-method`}>Способ публикации</label>
              <select id={`${prefix}-method`} value={method ?? ""} disabled={controlsDisabled}
                onChange={(event) => setMethod(event.target.value ? event.target.value as PublicationMethod : null)}>
                <option value="" disabled>Выберите способ</option>
                {compatible.map(({ method, label }) => <option key={method} value={method}>{label}</option>)}
              </select>
              {mode === "method" && active?.status === "scheduled" &&
                <p className="mt-1 text-xs text-muted-foreground">Дата и слот в графике сохранятся.</p>}
              {compatible.length === 0 && <p className="form-error">Для этого формата и площадки нет совместимого способа.</p>}
            </>
          )}
          {mode === "publish" && (
            <>
              <label htmlFor={`${prefix}-url`}>Ссылка на опубликованный пост · необязательно</label>
              <input id={`${prefix}-url`} type="url" maxLength={2048} placeholder="https://"
                value={url} disabled={controlsDisabled} onChange={(event) => setUrl(event.target.value)} />
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <Button variant="ghost" disabled={controlsDisabled} onClick={() => setMode(null)}>Отмена</Button>
            {mode === "plan" && <Button variant="outline" disabled={controlsDisabled} onClick={() => submit("plan", null)}>В резерв</Button>}
            <Button type="submit" disabled={controlsDisabled || ((mode === "plan" || mode === "publish") && !date) || (choosingMethod && !method)}>
              {pending ? "Сохраняем…" : mode === "method" ? "Сохранить способ" : mode === "reserve" ? "Сохранить в резерве" : "Сохранить"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
