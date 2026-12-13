"use client";

import { useContext } from "react";
import { ScheduleZone } from "./zone";
import { zoneLabel } from "@/lib/workspace-settings";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { readAutofillHistory, undoScheduleAutofill, type AutofillEvent } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { publicationLabel } from "@/lib/publication-methods";
import { displayDate, shiftDate, type Publication } from "@/lib/publications";
import { releaseCountLabel } from "@/lib/schedule-grouping";

const day = (date: string) => displayDate(date, { day: "numeric", month: "short" });

export function ScheduleHistoryDialog({ userId, week, platformName, onClose, onUndone }: {
  userId: string; week: string; platformName: (key: string) => string;
  onClose: () => void; onUndone: (saved: Publication[]) => void;
}) {
  const timeZone = useContext(ScheduleZone);
  const zone = zoneLabel(timeZone);
  const eventTime = new Intl.DateTimeFormat("ru-RU", {
    timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const [events, setEvents] = useState<AutofillEvent[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const latest = events?.[0];
  const hasMoves = latest?.releases?.some(({ origin }) => origin);
  const label = (release: NonNullable<AutofillEvent["releases"]>[number]) =>
    publicationLabel(release.platform, release.method, platformName(release.platform));

  useEffect(() => {
    dialog.current?.showModal();
    let active = true;
    void readAutofillHistory(userId, week).then((result) => {
      if (!active) return;
      if ("error" in result) setError(result.error);
      else setEvents(result.data);
    }).catch(() => { if (active) setError("Не удалось загрузить историю. Откройте её заново."); });
    return () => { active = false; };
  }, [userId, week]);

  async function undo() {
    if (!latest?.releases || pending) return;
    setPending(true);
    try {
      const result = await undoScheduleAutofill(userId, { week, id: latest.id });
      if ("error" in result) {
        const release = latest.releases.find(({ id }) => id === result.releaseId);
        setError(release ? `Отмена невозможна. «${release.title}» · ${label(release)} — ${result.error}. Все назначения сохранены.` : result.error);
        return;
      }
      onUndone(result.data);
    } catch {
      setError("Проверьте график и откройте историю заново.");
    } finally {
      setPending(false);
    }
  }

  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="history-heading"
    onCancel={(event) => { if (pending) event.preventDefault(); }} onClose={onClose}>
    <header className="flex items-start justify-between gap-2">
      <div>
        <h2 id="history-heading" className="text-xl font-semibold">История автозаполнения</h2>
        <p className="muted mt-1">{day(week)} — {day(shiftDate(week, 6))} · {zone}</p>
      </div>
      <IconButton label="Закрыть" icon={X} variant="ghost" disabled={pending} onClick={onClose} />
    </header>
    {error && <p role="alert" className="form-error mt-4 break-words">{error}</p>}
    {!events && !error && <p role="status" className="muted mt-4">Загружаем историю…</p>}
    {events?.length === 0 && <p className="muted mt-4">За эту неделю пока нет записей. Здесь появятся назначения после автозаполнения.</p>}
    {latest?.releases && !error && <div className="my-4 rounded-xl bg-muted p-3">
      <p className="text-sm">{hasMoves ? "Перенесённые выпуски вернутся на прежние места, новые — в резерв."
        : "Все выпуски последнего автозаполнения вернутся в резерв. Ручные назначения сохранятся."}</p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {confirm ? <>
          <Button disabled={pending} variant="ghost" onClick={() => setConfirm(false)}>Назад</Button>
          <Button disabled={pending} onClick={() => void undo()}>{pending ? "Возвращаем…" : hasMoves ? "Восстановить график" : "Вернуть в резерв"}</Button>
        </> : <Button variant="outline" onClick={() => setConfirm(true)}>Отменить пересчёт</Button>}
      </div>
    </div>}
    {events?.map((event, index) => {
      const stamp = eventTime.format(new Date(event.created_at));
      const reversed = events.some(({ reverses }) => reverses === event.id);
      if (!event.releases) return <p key={event.id} className="mt-4 py-2 text-sm font-medium">Пересчёт отменён · {stamp}</p>;
      return <details key={event.id} open={index === 0} className="border-t py-3">
        <summary className="cursor-pointer text-sm font-medium">
          {stamp} · {releaseCountLabel(event.releases.length)}{reversed && " · Отменено"}
        </summary>
        <ul className="mt-3 space-y-3">
          {event.releases.map((release) => <li key={release.id} className="break-words">
            <p className="font-medium">{release.title}</p>
            <p className="muted text-sm">{release.origin && `${day(release.origin.date)}, ${release.origin.time.slice(0, 5)} → `}{day(release.date)}, {release.time.slice(0, 5)} · {label(release)}</p>
          </li>)}
        </ul>
      </details>;
    })}
    {events?.length === 20 && <p className="muted text-sm">Показаны последние 20 событий недели.</p>}
  </dialog>;
}
