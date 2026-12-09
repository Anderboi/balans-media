"use client";

import { DragDropProvider, KeyboardSensor, useDraggable, useDroppable } from "@dnd-kit/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { moveScheduleEntry, removeReserveEntry, saveScheduleTemplate } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/section-header";
import { Surface } from "@/components/ui/surface";
import { displayDate, isPastPublicationDate, shiftDate, weekStart, type Publication, type PublicationEntry } from "@/lib/publications";
import { canPlace, fitsSlot, weekdays, type ScheduleSlot } from "@/lib/schedule-template";
import { formats, type Platform } from "@/lib/studio";
import { ScheduleDay } from "./schedule-day";
import { scheduleContentCategory } from "./schedule-content-category";
import { useScheduleEditing } from "./schedule-editing";
import { SchedulePublicationCard } from "./schedule-publication-card";
import { ScheduleSlot as ScheduleSlotCard } from "./schedule-slot";
import { ScheduleSlotDetails } from "./schedule-slot-details";
import { TemplateEditor } from "./template-editor";

const shortDate = { day: "numeric", month: "short" } as const;
type Target = { slot: ScheduleSlot; date: string };
type Template = { slots: ScheduleSlot[]; revision: number };
type CardVariant = "nested" | "reserve" | "outside";
const reserveTarget = "schedule:reserve";
const scheduleKeyboard = KeyboardSensor.configure({ offset: 36 });

function DraggableCard({ entry, variant, disabled, actions, picker, showCategory }: {
  entry: PublicationEntry;
  variant: CardVariant;
  disabled: boolean;
  actions?: ReactNode;
  picker?: ReactNode;
  showCategory?: boolean;
}) {
  const { ref, handleRef, isDragging } = useDraggable({ id: entry.id, disabled });
  return <SchedulePublicationCard entry={entry} variant={variant} dragRef={ref} handleRef={handleRef}
    isDragging={isDragging} disabled={disabled} actions={actions} picker={picker} showCategory={showCategory} />;
}

function DropZone({ dropId, disabled, accepts, children }: {
  dropId: string;
  disabled: boolean;
  accepts: (id: string | number) => boolean;
  children: (state: { ref: (element: Element | null) => void; isDropTarget: boolean }) => ReactNode;
}) {
  const { ref, isDropTarget } = useDroppable({ id: dropId, disabled, accept: ({ id }) => accepts(id) });
  return <>{children({ ref, isDropTarget })}</>;
}

export function ScheduleView({ userId, entries, start, today, failed, template, platforms }: {
  userId: string; entries: PublicationEntry[]; start: string; today: string; failed: boolean; template: Template; platforms: Platform[];
}) {
  const [savedTemplate, setSavedTemplate] = useState<Template>();
  const currentTemplate = savedTemplate && savedTemplate.revision > template.revision ? savedTemplate : template;
  const { editing, setEditing, busy, setBusy } = useScheduleEditing();
  const [selectedSlot, setSelectedSlot] = useState<{ slotId: string; date: string }>();
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const shouldScrollDetails = useRef(false);
  const desktopDetailsRef = useRef<HTMLDivElement>(null);
  const mobileDetailsRef = useRef<HTMLDivElement>(null);
  const [updates, setUpdates] = useState<Record<string, Publication>>({});
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [moving, setMoving] = useState<string>();
  const [picking, setPicking] = useState<string>();
  const [choice, setChoice] = useState("");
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
  const selectedTarget = selectedSlot
    ? targets.find(({ slot, date }) => slot.id === selectedSlot.slotId && date === selectedSlot.date)
    : undefined;
  if (selectedSlot && !selectedTarget) setSelectedSlot(undefined);
  const selectedEntries = selectedTarget ? entriesForTarget(selectedTarget) : [];
  const selectedPlatforms = selectedTarget
    ? selectedTarget.slot.platforms.map((key) => ({ key, label: platformLabels.get(key) ?? key }))
    : [];
  const details = selectedTarget ? <ScheduleSlotDetails
    slot={selectedTarget.slot}
    date={selectedTarget.date}
    weekday={weekdays[selectedTarget.slot.day]}
    category={scheduleContentCategory(selectedTarget.slot.format, selectedTarget.slot.platforms)}
    formatLabel={formats[selectedTarget.slot.format]}
    platforms={selectedPlatforms}
    entries={selectedEntries}
    onClose={closeDetails}
  /> : null;

  useEffect(() => {
    if (!shouldScrollDetails.current) return;
    shouldScrollDetails.current = false;
    const wrapper = window.matchMedia("(min-width: 1280px)").matches
      ? desktopDetailsRef.current
      : mobileDetailsRef.current;
    const panel = wrapper?.querySelector<HTMLElement>("[data-slot-details]");
    panel?.focus({ preventScroll: true });
    wrapper?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedSlot]);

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

  function entriesForTarget(target: Target) {
    return latest.filter((entry) => entry.status === "scheduled"
      && entry.scheduled_on === target.date
      && entry.schedule_slot === target.slot.id
      && fitsSlot(target.slot, target.date, entry.material.format, entry.platform_key));
  }

  function clearDetails() {
    setSelectedSlot(undefined);
    shouldScrollDetails.current = false;
    detailsTrigger.current = null;
  }

  function closeDetails() {
    const trigger = detailsTrigger.current;
    clearDetails();
    trigger?.focus();
  }

  function selectSlot(slotId: string, date: string, trigger: HTMLButtonElement) {
    if (selectedSlot?.slotId === slotId && selectedSlot.date === date) {
      closeDetails();
      return;
    }
    detailsTrigger.current = trigger;
    shouldScrollDetails.current = true;
    setSelectedSlot({ slotId, date });
  }

  function card(entry: PublicationEntry, variant: CardVariant) {
    const platform = encodeURIComponent(entry.platform_key);
    const disabled = busy || editing;
    const actions = <>
      <Button variant="ghost" disabled={disabled} onClick={() => {
        setPicking(picking === entry.id ? undefined : entry.id); setChoice("");
      }}>{picking === entry.id ? "Отмена" : "Выбрать слот"}</Button>
      {entry.status === "scheduled" && <Button variant="ghost" disabled={disabled} onClick={() => move(entry, null)}>В резерв</Button>}
      {variant === "reserve" && <>
        <Link className="schedule-edit" href={`/studio/${entry.item_id}?platform=${platform}#variant-${platform}`}>Изменить</Link>
        <Button variant="ghost" className="text-destructive" disabled={disabled || Boolean(moving)}
          aria-label={`Удалить из резерва «${entry.material.title}» · ${entry.platform.label}`}
          onClick={() => {
            setPicking(undefined);
            setRemoving(entry);
            setRemoveError("");
            removeDialog.current?.showModal();
          }}>Удалить</Button>
      </>}
    </>;
    const picker = picking === entry.id ? <>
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
    </> : undefined;
    return <DraggableCard key={entry.id} entry={entry} variant={variant} disabled={disabled}
      actions={actions} picker={picker} showCategory={variant === "outside"} />;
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
    <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
      <section className="@container min-w-0" aria-labelledby="schedule-week">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="schedule-week" className="break-words font-serif text-2xl font-normal leading-tight text-foreground">
              {displayDate(start, shortDate)} — {displayDate(days.at(-1) ?? start, { ...shortDate, year: "numeric" })}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Часовой пояс · Москва (МСК)</p>
          </div>
          <nav className="flex flex-wrap items-center gap-2" aria-label="Недели графика">
            <Link className="week-control bg-card" href={`/schedule?week=${weekStart(shiftDate(start, -7))}`} aria-label="Предыдущая неделя"><ArrowLeft size={17} /></Link>
            <Link className="week-control bg-card" href={`/schedule?week=${weekStart(today)}`}>Эта неделя</Link>
            <Link className="week-control bg-card" href={`/schedule?week=${weekStart(shiftDate(start, 7))}`} aria-label="Следующая неделя"><ArrowRight size={17} /></Link>
          </nav>
        </div>
        {failed ? <p className="mt-4 text-sm text-destructive" role="alert">Не удалось загрузить график. Обновите страницу.</p> : <>
          {message && (!editing || message.error) && <p className={message.error ? "form-error mt-3" : "muted mt-3"} role={message.error ? "alert" : "status"}>{message.text}</p>}
          {editing ? <TemplateEditor initial={currentTemplate.slots} platforms={platforms} busy={busy} cancel={() => {
            setEditing(false);
            setPicking(undefined);
            setMessage(undefined);
            clearDetails();
          }}
            save={(slots) => void perform(async () => {
              const result = await saveScheduleTemplate(userId, { slots, revision: currentTemplate.revision });
              if ("error" in result) { setMessage({ text: result.error, error: true }); return; }
              setSavedTemplate({ slots, revision: result.revision });
              setEditing(false);
              setPicking(undefined);
              clearDetails();
              setMessage({ text: "Шаблон недели сохранён." });
            })} /> : <ol className="mt-4 space-y-3">
            {days.map((day, index) => {
              const past = isPastPublicationDate(day, today);
              const slots = targets.filter((target) => target.date === day);
              const scheduled = latest.filter((entry) => entry.scheduled_on === day && entry.status === "scheduled");
              const outside = scheduled.filter((entry) => !slots.some(({ slot }) => slot.id === entry.schedule_slot
                && fitsSlot(slot, day, entry.material.format, entry.platform_key)));
              return <ScheduleDay key={day} date={day} weekday={weekdays[index]} isToday={day === today} isPast={past}
                isEmpty={slots.length === 0 && outside.length === 0}
                emptyDescription={index === 6 ? "Резерв, аналитика и подготовка следующей недели" : undefined}
                outside={outside.length ? outside.map((entry) => card(entry, "outside")) : undefined}>
                {slots.map((target) => {
                  const { slot } = target;
                  const placed = scheduled.filter((entry) => entry.schedule_slot === slot.id && !outside.includes(entry));
                  const compatible = available.includes(target);
                  const freePlatforms = slot.platforms.filter((key) => !placed.some((entry) => entry.platform_key === key)).length;
                  const isSelected = selectedSlot?.slotId === slot.id && selectedSlot.date === day;
                  return <Fragment key={slot.id}>
                    <DropZone dropId={slot.id} disabled={past || busy}
                      accepts={(id) => {
                        const entry = latest.find((item) => item.id === id);
                        return Boolean(entry && canPlace(entry, slot, day, today, latest));
                      }}>
                      {({ ref, isDropTarget }) => <ScheduleSlotCard
                        slot={slot}
                        category={scheduleContentCategory(slot.format, slot.platforms)}
                        formatLabel={formats[slot.format]}
                        platforms={slot.platforms.map((key) => ({ key, label: platformLabels.get(key) ?? key }))}
                        publications={placed.length ? placed.map((entry) => card(entry, "nested")) : undefined}
                        freePlatforms={freePlatforms}
                        dropState={active ? (compatible ? "available" : "blocked") : undefined}
                        isDropTarget={isDropTarget}
                        disabled={past || busy}
                        selected={isSelected}
                        onSelect={(trigger) => selectSlot(slot.id, day, trigger)}
                        dropRef={ref}
                      />}
                    </DropZone>
                    {isSelected && details && <div ref={mobileDetailsRef} className="xl:hidden">{details}</div>}
                  </Fragment>;
                })}
              </ScheduleDay>;
            })}
          </ol>}
        </>}
      </section>
      <div className="min-w-0 space-y-5">
        <DropZone dropId={reserveTarget} disabled={busy || editing || failed}
          accepts={(id) => latest.some((entry) => entry.id === id && entry.status === "scheduled")}>
          {({ ref, isDropTarget }) => <section ref={ref} data-over={isDropTarget || undefined}
            data-details-open={!editing && details ? "true" : undefined}
            className="schedule-reserve min-w-0 rounded-panel" aria-labelledby="schedule-reserve">
            <Surface variant="panel" className="min-w-0 p-5">
              <SectionHeader id="schedule-reserve" headingRef={reserveHeading} headingTabIndex={-1} title="Резерв"
                count={failed ? undefined : reserve.length}
                description="Перетащите готовый выпуск на подходящий слот или нажмите «Выбрать слот»." />
              {failed ? <p className="mt-3 text-sm text-muted-foreground">Резерв недоступен.</p>
                : reserve.length ? <ul className="publication-list schedule-cards mt-4">{reserve.map((entry) => card(entry, "reserve"))}</ul>
                  : <EmptyState compact dashed className="mt-4" title="Резерв пуст" description="Здесь появятся выпуски без даты." />}
            </Surface>
          </section>}
        </DropZone>
        {!editing && details && <div ref={desktopDetailsRef} className="hidden xl:block">{details}</div>}
      </div>
    </div>
    <dialog ref={removeDialog} className="idea-dialog removal-dialog"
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
