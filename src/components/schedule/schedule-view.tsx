"use client";

import { DragDropProvider, KeyboardSensor, useDraggable, useDroppable } from "@dnd-kit/react";
import { ArrowLeft, ArrowRight, GripVertical } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { moveScheduleEntry, removeReserveEntry, saveScheduleTemplate } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { displayDate, isPastPublicationDate, shiftDate, weekStart, type Publication, type PublicationEntry } from "@/lib/publications";
import { canPlace, fitsSlot, weekdays, type ScheduleSlot } from "@/lib/schedule-template";
import { formats, type Platform } from "@/lib/studio";
import { TemplateEditor } from "./template-editor";

const shortDate = { day: "numeric", month: "short" } as const;
type Target = { slot: ScheduleSlot; date: string };
type Template = { slots: ScheduleSlot[]; revision: number };
const reserveTarget = "schedule:reserve";
const scheduleKeyboard = KeyboardSensor.configure({ offset: 36 });

function DraggableCard({ entry, disabled, children }: { entry: PublicationEntry; disabled: boolean; children: ReactNode }) {
  const { ref, handleRef, isDragging } = useDraggable({ id: entry.id, disabled });
  return <li ref={ref} className="schedule-card" data-dragging={isDragging || undefined}>
    <button ref={handleRef} type="button" className="schedule-drag-handle" disabled={disabled}
      aria-label={`Перетащить «${entry.material.title}» · ${entry.platform.label}`} aria-describedby="schedule-drag-instructions">
      <GripVertical size={17} aria-hidden="true" />
    </button>
    {children}
  </li>;
}

function DropZone({ dropId, disabled, accepts, ...props }: Omit<ComponentProps<"section">, "ref"> & {
  dropId: string; disabled: boolean; accepts: (id: string | number) => boolean;
}) {
  const { ref, isDropTarget } = useDroppable({ id: dropId, disabled, accept: ({ id }) => accepts(id) });
  return <section {...props} ref={ref} data-over={isDropTarget || undefined} />;
}

export function ScheduleView({ userId, entries, start, today, failed, template, platforms }: {
  userId: string; entries: PublicationEntry[]; start: string; today: string; failed: boolean; template: Template; platforms: Platform[];
}) {
  const [savedTemplate, setSavedTemplate] = useState<Template>();
  const currentTemplate = savedTemplate && savedTemplate.revision > template.revision ? savedTemplate : template;
  const [updates, setUpdates] = useState<Record<string, Publication>>({});
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState<string>();
  const [picking, setPicking] = useState<string>();
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [removing, setRemoving] = useState<PublicationEntry>();
  const [removeError, setRemoveError] = useState("");
  const pending = useRef(false);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const reserveHeading = useRef<HTMLHeadingElement>(null);
  const latest = entries.filter(({ id }) => !removed.has(id))
    .map((entry) => updates[entry.id]?.revision > entry.revision ? { ...entry, ...updates[entry.id] } : entry);
  const reserve = latest.filter((entry) => entry.status === "reserve");
  const active = latest.find(({ id }) => id === (moving ?? picking));
  const days = [...new Set(Array.from({ length: 7 }, (_, index) => shiftDate(start, index)))];
  const targets = currentTemplate.slots.flatMap((slot) => days[slot.day] ? [{ slot, date: days[slot.day] }] : [])
    .sort((a, b) => a.date.localeCompare(b.date) || a.slot.time.localeCompare(b.slot.time));
  const available = active ? targets.filter(({ slot, date }) => canPlace(active, slot, date, today, latest)) : [];
  const platformLabels = new Map(platforms.map(({ key, label }) => [key, label]));

  async function perform(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage(undefined);
    try { await action(); }
    catch { setMessage({ text: "Не удалось сохранить изменения.", error: true }); }
    finally { pending.current = false; setBusy(false); }
  }

  function move(entry: PublicationEntry, target: Target | null) {
    if (target && !canPlace(entry, target.slot, target.date, today, latest)) return;
    void perform(async () => {
      const result = await moveScheduleEntry(userId, {
        id: entry.id, revision: entry.revision, templateRevision: currentTemplate.revision,
        target: target && { date: target.date, slot: target.slot.id },
      });
      if ("error" in result) { setMessage({ text: result.error, error: true }); return; }
      setUpdates((current) => ({ ...current, [entry.id]: result.data }));
      setPicking(undefined);
      setMessage({ text: target ? `Перенесено на ${displayDate(target.date, shortDate)} · ${target.slot.time} МСК.` : "Выпуск возвращён в резерв." });
    });
  }

  function confirmRemoval() {
    if (!removing) return;
    void perform(async () => {
      setRemoveError("");
      try {
        const result = await removeReserveEntry(userId, {
          id: removing.id, revision: removing.revision, itemId: removing.item_id,
        });
        if ("error" in result) { setRemoveError(result.error); return; }
        setRemoved((current) => new Set([...current, removing.id]));
        setMessage({ text: "Выпуск удалён из резерва." });
        removeDialog.current?.close();
        reserveHeading.current?.focus();
      } catch {
        setRemoveError("Не удалось удалить выпуск из резерва.");
      }
    });
  }

  function card(entry: PublicationEntry) {
    const platform = encodeURIComponent(entry.platform_key);
    return <DraggableCard key={entry.id} entry={entry} disabled={busy || editing}>
      <div>
        <Link className="publication-title" href={`/studio/${entry.item_id}`}>{entry.material.title}</Link>
        <p className="muted">{entry.platform.label} · {formats[entry.material.format]}{entry.scheduled_time && ` · ${entry.scheduled_time.slice(0, 5)} МСК`}</p>
      </div>
      <div className="schedule-card-actions">
        <Button variant="ghost" disabled={busy || editing} onClick={() => {
          setPicking(picking === entry.id ? undefined : entry.id); setChoice("");
        }}>{picking === entry.id ? "Отмена" : "Выбрать слот"}</Button>
        {entry.status === "scheduled" && <Button variant="ghost" disabled={busy || editing} onClick={() => move(entry, null)}>В резерв</Button>}
        {entry.status === "reserve" && <>
          <Link className="schedule-edit" href={`/studio/${entry.item_id}?platform=${platform}#variant-${platform}`}>Изменить</Link>
          <Button variant="ghost" className="text-destructive" disabled={busy || editing || Boolean(moving)}
            aria-label={`Удалить из резерва «${entry.material.title}» · ${entry.platform.label}`}
            onClick={() => {
              setPicking(undefined);
              setRemoving(entry);
              setRemoveError("");
              removeDialog.current?.showModal();
            }}>Удалить</Button>
        </>}
      </div>
      {picking === entry.id && <div className="schedule-picker">
        {available.length ? <>
          <select aria-label="Подходящие слоты" value={choice} disabled={busy} onChange={(event) => setChoice(event.target.value)}>
            <option value="">Выберите слот</option>
            {available.map(({ slot, date }) => <option value={slot.id} key={slot.id}>{displayDate(date, shortDate)} · {slot.time} · {slot.title}</option>)}
          </select>
          <Button variant="outline" disabled={!choice || busy} onClick={() => {
            const target = available.find(({ slot }) => slot.id === choice);
            if (target) move(entry, target);
          }}>Перенести</Button>
        </> : <p className="muted">На этой неделе нет свободных слотов для этого формата и площадки.</p>}
      </div>}
    </DraggableCard>;
  }

  return <DragDropProvider sensors={(defaults) => defaults.map((sensor) => sensor === KeyboardSensor ? scheduleKeyboard : sensor)}
    onDragStart={({ operation }) => {
    if (typeof operation.source?.id !== "string") return;
    setPicking(undefined);
    setMoving(operation.source.id);
  }} onDragEnd={({ canceled, operation }) => {
    setMoving(undefined);
    if (canceled || busy || editing || !operation.target) return;
    const entry = latest.find(({ id }) => id === operation.source?.id);
    if (!entry) return;
    if (operation.target.id === reserveTarget) {
      if (entry.status === "scheduled") move(entry, null);
      return;
    }
    const target = targets.find(({ slot }) => slot.id === operation.target?.id);
    if (target) move(entry, target);
  }}>
    <p className="sr-only" id="schedule-drag-instructions">Пробел — взять или перетащить сюда. Стрелки — переместить. Escape — отменить.</p>
    <div className="schedule-layout">
    <section className="work-section" aria-labelledby="schedule-week">
      <div className="section-heading studio-heading">
        <h2 id="schedule-week">{displayDate(start, shortDate)} — {displayDate(days.at(-1) ?? start, { ...shortDate, year: "numeric" })}</h2>
        <nav className="studio-actions" aria-label="Недели графика">
          <Link className="week-control" href={`/schedule?week=${weekStart(shiftDate(start, -7))}`} aria-label="Предыдущая неделя"><ArrowLeft size={17} /></Link>
          <Link className="week-control" href={`/schedule?week=${weekStart(today)}`}>Эта неделя</Link>
          <Link className="week-control" href={`/schedule?week=${weekStart(shiftDate(start, 7))}`} aria-label="Следующая неделя"><ArrowRight size={17} /></Link>
        </nav>
      </div>
      {failed ? <p role="alert">Не удалось загрузить график. Обновите страницу.</p> : <>
        <div className="studio-actions schedule-toolbar">
          {!editing && <Button variant="outline" disabled={busy || !platforms.length} onClick={() => {
            setPicking(undefined); setMessage(undefined); setEditing(true);
          }}>Изменить шаблон недели</Button>}
        </div>
        {message && <p className={message.error ? "form-error" : "muted"} role={message.error ? "alert" : "status"}>{message.text}</p>}
        {editing ? <TemplateEditor initial={currentTemplate.slots} platforms={platforms} busy={busy} cancel={() => setEditing(false)}
          save={(slots) => void perform(async () => {
            const result = await saveScheduleTemplate(userId, { slots, revision: currentTemplate.revision });
            if ("error" in result) { setMessage({ text: result.error, error: true }); return; }
            setSavedTemplate({ slots, revision: result.revision });
            setEditing(false);
            setMessage({ text: "Шаблон недели сохранён." });
          })} /> : <ol className="schedule-days">
          {days.map((day, index) => {
            const past = isPastPublicationDate(day, today);
            const slots = targets.filter((target) => target.date === day);
            const scheduled = latest.filter((entry) => entry.scheduled_on === day && entry.status === "scheduled");
            const outside = scheduled.filter((entry) => !slots.some(({ slot }) => slot.id === entry.schedule_slot
              && fitsSlot(slot, day, entry.material.format, entry.platform_key)));
            return <li key={day} className="schedule-day">
              <h3 className={day === today ? "schedule-current" : undefined}>
                <time dateTime={day}>{weekdays[index]}{" "}<span>{displayDate(day, shortDate)}</span></time>
                {past && <span>Прошедший день</span>}
              </h3>
              <div>
                {slots.map((target) => {
                  const { slot } = target;
                  const placed = scheduled.filter((entry) => entry.schedule_slot === slot.id && !outside.includes(entry));
                  const compatible = available.includes(target);
                  return <DropZone key={slot.id} dropId={slot.id} disabled={past || busy} className="schedule-slot" data-format={slot.format}
                    data-drop={past ? "no" : active ? compatible ? "yes" : "no" : undefined}
                    accepts={(id) => {
                      const entry = latest.find((item) => item.id === id);
                      return Boolean(entry && canPlace(entry, slot, day, today, latest));
                    }}>
                    <div className="schedule-slot-heading"><h4>{slot.title}</h4><span>{slot.time} МСК</span></div>
                    {slot.description && <p className="schedule-topic">{slot.description}</p>}
                    <p className="muted">{formats[slot.format]} · {slot.platforms.map((key) => platformLabels.get(key) ?? key).join(" · ")}</p>
                    {placed.length > 0 && <ul className="publication-list schedule-cards">{placed.map(card)}</ul>}
                  </DropZone>;
                })}
                {!slots.length && <p className="schedule-rest">{index === 6 ? "Резерв, аналитика и подготовка следующей недели" : "На этот день слоты не заданы"}</p>}
                {outside.length > 0 && <div className="schedule-outside"><h4>Вне шаблона</h4><ul className="publication-list schedule-cards">{outside.map(card)}</ul></div>}
              </div>
            </li>;
          })}
        </ol>}
      </>}
    </section>
    <DropZone dropId={reserveTarget} disabled={busy || editing || failed} className="work-section schedule-reserve" aria-labelledby="schedule-reserve"
      accepts={(id) => latest.some((entry) => entry.id === id && entry.status === "scheduled")}>
      <div className="section-heading"><h2 id="schedule-reserve" ref={reserveHeading} tabIndex={-1}>Резерв</h2></div>
      {failed ? <p className="muted">Резерв недоступен.</p> : <>
        <p className="muted schedule-reserve-help">Возьмите выпуск за значок слева или нажмите «Выбрать слот».</p>
        {reserve.length ? <ul className="publication-list schedule-cards">{reserve.map(card)}</ul>
          : <p className="muted">Здесь появятся выпуски без даты.</p>}
      </>}
    </DropZone>
    </div>
    <dialog ref={removeDialog} className="idea-dialog reserve-remove-dialog"
      aria-labelledby="reserve-remove-title" aria-describedby="reserve-remove-description"
      onCancel={(event) => { if (pending.current) event.preventDefault(); }}
      onClose={() => setRemoving(undefined)}>
      <div className="dialog-heading"><h2 id="reserve-remove-title">Удалить выпуск из резерва?</h2></div>
      <p id="reserve-remove-description">
        {removing && <>«{removing.material.title}» · {removing.platform.label}. </>}
        Материал и текст для площадки останутся в Studio.
      </p>
      {removeError && <p className="form-error" role="alert">{removeError}</p>}
      <div className="form-actions">
        <Button variant="ghost" disabled={busy} onClick={() => removeDialog.current?.close()}>Отмена</Button>
        <Button variant="outline" className="border-destructive text-destructive" disabled={busy || !removing}
          onClick={confirmRemoval}>{busy ? "Удаляем…" : "Удалить выпуск"}</Button>
      </div>
    </dialog>
  </DragDropProvider>;
}
