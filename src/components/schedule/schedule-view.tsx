"use client";

import { DragDropProvider, DragOverlay, KeyboardSensor, useDraggable, useDroppable } from "@dnd-kit/react";
import { ArrowLeft, ArrowRight, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { moveScheduleEntry, removeReserveEntry, saveScheduleTemplate } from "@/app/studio/schedule-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { displayDate, isPastPublicationDate, shiftDate, weekStart, type Publication, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import { canFillSlot, dayCompletion, filterCounts, filterTargets, slotCompletion, weekCompletion, type ScheduleFilter, type ScheduleTarget } from "@/lib/schedule-completion";
import { fitsSlot, slotTargets, weekdays, type ScheduleSlot } from "@/lib/schedule-template";
import { formats, type Platform } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { ScheduleDay } from "./schedule-day";
import { scheduleSlotCategory } from "./schedule-content-category";
import { useScheduleEditing } from "./schedule-editing";
import { SchedulePublicationCard } from "./schedule-publication-card";
import { ScheduleReserve } from "./schedule-reserve";
import { ScheduleReservePicker } from "./schedule-reserve-picker";
import { ScheduleSlot as ScheduleSlotCard } from "./schedule-slot";
import { ScheduleSlotDetails } from "./schedule-slot-details";
import { ScheduleSlotPicker } from "./schedule-slot-picker";
import { TemplateEditor } from "./template-editor";

const shortDate = { day: "numeric", month: "short" } as const;
type Template = { slots: ScheduleSlot[]; revision: number };
type CardVariant = "nested" | "reserve" | "outside";
const reserveTarget = "schedule:reserve";
const filterLabels: Record<ScheduleFilter, string> = { all: "Все", need: "Нужно назначить", assigned: "Назначено" };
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
  const [assigning, setAssigning] = useState<{ slotId: string; date: string }>();
  const [assignmentChoice, setAssignmentChoice] = useState("");
  const [filter, setFilter] = useState<ScheduleFilter>("all");
  const filterBeforeDrag = useRef<ScheduleFilter | undefined>(undefined);
  const [dragFilterNote, setDragFilterNote] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [removing, setRemoving] = useState<PublicationEntry>();
  const [removeError, setRemoveError] = useState("");
  const pending = useRef(false);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const removeHeading = useRef<HTMLHeadingElement>(null);
  const reserveHeading = useRef<HTMLHeadingElement>(null);
  const latest = entries.filter(({ id }) => !removed.has(id))
    .map((entry) => updates[entry.id]?.revision > entry.revision ? { ...entry, ...updates[entry.id] } : entry);
  const reserve = latest.filter((entry) => entry.status === "reserve");
  const active = latest.find(({ id }) => id === (moving ?? picking));
  const days = [...new Set(Array.from({ length: 7 }, (_, index) => shiftDate(start, index)))];
  const targets: ScheduleTarget[] = currentTemplate.slots.flatMap((slot) => days[slot.day] ? [{ slot, date: days[slot.day] }] : [])
    .sort((a, b) => a.date.localeCompare(b.date) || a.slot.time.localeCompare(b.slot.time));
  function canFill(target: ScheduleTarget, entry: PublicationEntry) {
    return canFillSlot(target, entry, latest, today);
  }
  const available = active ? targets.filter((target) => canFill(target, active)) : [];
  const week = weekCompletion(targets, latest);
  const counts = filterCounts(targets, latest, today);
  const platformLabels = new Map(platforms.map(({ key, label }) => [key, label]));
  function targetPlatforms(slot: ScheduleSlot) {
    return slotTargets(slot).map(({ platformKey, method }) => ({
      key: platformKey,
      label: publicationLabel(platformKey, method, platformLabels.get(platformKey) ?? platformKey),
    }));
  }
  const selectedTarget = selectedSlot
    ? targets.find(({ slot, date }) => slot.id === selectedSlot.slotId && date === selectedSlot.date)
    : undefined;
  if (selectedSlot && !selectedTarget) setSelectedSlot(undefined);
  const assigningTarget = assigning
    ? targets.find(({ slot, date }) => slot.id === assigning.slotId && date === assigning.date)
    : undefined;
  if (assigning && !assigningTarget) { setAssigning(undefined); setAssignmentChoice(""); }
  const assignmentOptions = assigningTarget
    ? reserve.filter((entry) => canFill(assigningTarget, entry))
    : [];
  const selectedEntries = selectedTarget ? entriesForTarget(selectedTarget) : [];
  const selectedPlatforms = selectedTarget ? targetPlatforms(selectedTarget.slot) : [];
  const details = selectedTarget ? <ScheduleSlotDetails
    slot={selectedTarget.slot}
    date={selectedTarget.date}
    weekday={weekdays[selectedTarget.slot.day]}
    category={scheduleSlotCategory(selectedTarget.slot)}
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

  function move(entry: PublicationEntry, target: ScheduleTarget | null) {
    if (target && !canFill(target, entry)) return;
    void perform(async () => {
      const result = await moveScheduleEntry(userId, {
        id: entry.id, revision: entry.revision, templateRevision: currentTemplate.revision,
        target: target && { date: target.date, slot: target.slot.id },
      });
      if ("error" in result) { setMessage({ text: result.error, error: true }); return; }
      setUpdates((current) => ({ ...current, [entry.id]: result.data }));
      setPicking(undefined);
      setAssigning(undefined);
      setAssignmentChoice("");
      setMessage({ text: target ? `Перенесено на ${displayDate(target.date, shortDate)} · ${target.slot.time} МСК.` : "Выпуск возвращён в резерв." });
    });
  }

  function confirmRemoval() {
    if (!removing) return;
    removeHeading.current?.focus();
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

  function entriesForTarget(target: ScheduleTarget) {
    return slotCompletion(target.slot, target.date, latest).entries;
  }

  function applyFilter(next: ScheduleFilter) {
    setFilter(next);
    setPicking(undefined);
    setAssigning(undefined);
    setAssignmentChoice("");
  }

  function toggleAssignment(slotId: string, date: string) {
    if (assigning?.slotId === slotId && assigning.date === date) {
      setAssigning(undefined);
      setAssignmentChoice("");
      return;
    }
    setPicking(undefined);
    setAssigning({ slotId, date });
    setAssignmentChoice("");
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
    const locked = entry.status === "published";
    const disabled = busy || editing || locked;
    const actions = locked ? undefined : variant === "reserve" ? <>
      <Button variant="outline" disabled={disabled} onClick={() => {
        setPicking(picking === entry.id ? undefined : entry.id); setChoice("");
      }}>{picking === entry.id ? "Отмена" : "Выбрать слот"}</Button>
      <Link className={cn(buttonVariants({ variant: "ghost" }), "size-11 shrink-0 px-0 md:size-10")}
        href={`/studio/${entry.item_id}?platform=${platform}#variant-${platform}`}
        aria-label="Редактировать выпуск" title="Редактировать выпуск">
        <Pencil size={17} aria-hidden="true" />
      </Link>
      <IconButton label="Удалить выпуск из резерва" icon={Trash2} variant="destructive"
        disabled={disabled || Boolean(moving)} onClick={() => {
          setPicking(undefined);
          setRemoving(entry);
          setRemoveError("");
          removeDialog.current?.showModal();
        }} />
    </> : <>
      <Button variant="ghost" className="min-h-9 px-2 text-xs" disabled={disabled} onClick={() => {
        setPicking(picking === entry.id ? undefined : entry.id); setChoice("");
      }}>{picking === entry.id ? "Отмена" : "Выбрать слот"}</Button>
      {entry.status === "scheduled" && <Button variant="ghost" className="min-h-9 px-2 text-xs" disabled={disabled} onClick={() => move(entry, null)}>В резерв</Button>}
    </>;
    const picker = !locked && picking === entry.id ? <ScheduleSlotPicker
      targets={available}
      value={choice}
      onChange={setChoice}
      onConfirm={() => {
        const target = available.find(({ slot }) => slot.id === choice);
        if (target) move(entry, target);
      }}
      busy={busy}
      error={message?.error ? message.text : undefined}
    /> : undefined;
    return <DraggableCard key={entry.id} entry={entry} variant={variant} disabled={disabled}
      actions={actions} picker={picker} showCategory={variant === "outside"} />;
  }

  return <DragDropProvider sensors={(defaults) => defaults.map((sensor) => sensor === KeyboardSensor ? scheduleKeyboard : sensor)}
    onDragStart={({ operation }) => {
    if (typeof operation.source?.id !== "string") return;
    if (filter !== "all") {
      filterBeforeDrag.current = filter;
      setFilter("all");
      setDragFilterNote(true);
    }
    setPicking(undefined);
    setAssigning(undefined);
    setAssignmentChoice("");
    setMoving(operation.source.id);
  }} onDragEnd={({ canceled, operation }) => {
    const previousFilter = filterBeforeDrag.current;
    filterBeforeDrag.current = undefined;
    setDragFilterNote(false);
    setMoving(undefined);
    if (previousFilter) setFilter(previousFilter);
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
    <div className={cn("grid min-w-0 grid-cols-1 items-start gap-5", !editing && "xl:grid-cols-[minmax(0,1fr)_350px]")}>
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
          {message && !editing && <p className={message.error ? "form-error mt-3" : "muted mt-3"} role={message.error ? "alert" : "status"}>{message.text}</p>}
          {editing ? <TemplateEditor initial={currentTemplate.slots} platforms={platforms} busy={busy}
            error={message?.error ? message.text : undefined} cancel={() => {
            setEditing(false);
            setPicking(undefined);
            setAssigning(undefined);
            setAssignmentChoice("");
            setMessage(undefined);
            clearDetails();
          }}
            save={(slots) => void perform(async () => {
              const result = await saveScheduleTemplate(userId, { slots, revision: currentTemplate.revision });
              if ("error" in result) { setMessage({ text: result.error, error: true }); return; }
              setSavedTemplate({ slots, revision: result.revision });
              setEditing(false);
              setPicking(undefined);
              setAssigning(undefined);
              setAssignmentChoice("");
              clearDetails();
              setMessage({ text: "Шаблон недели сохранён." });
            })} /> : <>
              <section aria-label="Заполненность недели" className="mt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">
                    {week.assignedSlots} из {week.totalSlots} слотов заполнено · {week.percent}%
                  </p>
                  {week.partialSlots > 0 && <p className="text-xs text-muted-foreground">{week.partialSlots} частично</p>}
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Заполненность недели"
                  aria-valuemin={0} aria-valuemax={100} aria-valuenow={week.percent}>
                  <div className="h-full rounded-full bg-success" style={{ width: `${week.percent}%` }} />
                </div>
              </section>
              <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Фильтр слотов">
                {(Object.keys(filterLabels) as ScheduleFilter[]).map((value) => {
                  const selected = filter === value;
                  return <button key={value} type="button" aria-pressed={selected} onClick={() => applyFilter(value)}
                    className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-control border px-2.5 text-xs font-medium transition-colors md:min-h-9",
                      selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-muted")}>
                    {filterLabels[value]}
                    <span className={cn("font-mono tabular-nums", selected ? "text-background/70" : "text-muted-foreground")}>{counts[value]}</span>
                  </button>;
                })}
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">Прошедшие незаполненные слоты видны во «Все».</p>
              {dragFilterNote && <p className="mt-2 text-xs text-muted-foreground" role="status">Для переноса показаны все слоты.</p>}
              <ol className="mt-4 space-y-3">
                {days.map((day, index) => {
                  const past = isPastPublicationDate(day, today);
                  const dayTargets = targets.filter((target) => target.date === day);
                  const completion = dayCompletion(dayTargets, latest);
                  const visibleTargets = filterTargets(dayTargets, latest, filter, today);
                  const dayEntries = latest.filter((entry) => entry.scheduled_on === day && entry.status !== "reserve");
                  const outside = dayEntries.filter((entry) => !dayTargets.some(({ slot }) => slot.id === entry.schedule_slot
                    && fitsSlot(slot, day, entry.material.format, entry.platform_key, entry.publication_method ?? null)));
                  const visibleOutside = filter === "all" ? outside : [];
                  if (filter !== "all" && visibleTargets.length === 0) return null;
                  return <ScheduleDay key={day} date={day} weekday={weekdays[index]} isToday={day === today} isPast={past}
                    completion={completion}
                    isEmpty={dayTargets.length === 0 && visibleOutside.length === 0}
                    emptyDescription={index === 6 ? "Резерв, аналитика и подготовка следующей недели" : undefined}
                    outside={visibleOutside.length ? visibleOutside.map((entry) => card(entry, "outside")) : undefined}>
                    {visibleTargets.map((target) => {
                      const { slot } = target;
                      const slotState = slotCompletion(slot, day, latest);
                      const compatible = available.includes(target);
                      const isSelected = selectedSlot?.slotId === slot.id && selectedSlot.date === day;
                      const isAssigning = assigning?.slotId === slot.id && assigning.date === day;
                      return <Fragment key={slot.id}>
                        <DropZone dropId={slot.id} disabled={past || busy}
                          accepts={(id) => {
                            const entry = latest.find((item) => item.id === id);
                            return Boolean(entry && canFill({ slot, date: day }, entry));
                          }}>
                          {({ ref, isDropTarget }) => <ScheduleSlotCard
                            slot={slot}
                            category={scheduleSlotCategory(slot)}
                            formatLabel={formats[slot.format]}
                            platforms={targetPlatforms(slot)}
                            completion={slotState}
                            publications={slotState.entries.length ? <ul className="space-y-1.5">{slotState.entries.map((entry) => card(entry, "nested"))}</ul> : undefined}
                            dropState={active ? (compatible ? "available" : "blocked") : undefined}
                            isDropTarget={isDropTarget}
                            disabled={past || busy}
                            past={past}
                            selected={isSelected}
                            onSelect={(trigger) => selectSlot(slot.id, day, trigger)}
                            dropRef={ref}
                            assigning={isAssigning}
                            onAssign={() => toggleAssignment(slot.id, day)}
                            assignmentPicker={isAssigning ? <ScheduleReservePicker
                              entries={assignmentOptions}
                              value={assignmentChoice}
                              onChange={setAssignmentChoice}
                              onConfirm={() => {
                                const entry = assignmentOptions.find((item) => item.id === assignmentChoice);
                                if (entry) move(entry, target);
                              }}
                              busy={busy}
                              error={message?.error ? message.text : undefined}
                            /> : undefined}
                          />}
                        </DropZone>
                        {isSelected && details && <div ref={mobileDetailsRef} className="xl:hidden">{details}</div>}
                      </Fragment>;
                    })}
                  </ScheduleDay>;
                })}
              </ol>
            </>}
        </>}
      </section>
      {!editing && <div className="min-w-0 self-stretch space-y-5">
        <DropZone dropId={reserveTarget} disabled={busy || editing || failed}
          accepts={(id) => latest.some((entry) => entry.id === id && entry.status === "scheduled")}>
          {({ ref, isDropTarget }) => <ScheduleReserve
            dropRef={ref}
            isDropTarget={isDropTarget}
            detailsOpen={Boolean(details)}
            count={reserve.length}
            failed={failed}
            headingRef={reserveHeading}>
            {reserve.map((entry) => card(entry, "reserve"))}
          </ScheduleReserve>}
        </DropZone>
        {details && <div ref={desktopDetailsRef} className="hidden xl:block">{details}</div>}
      </div>}
    </div>
    <dialog ref={removeDialog} className="idea-dialog removal-dialog"
      aria-labelledby="reserve-remove-title" aria-describedby="reserve-remove-description"
      onCancel={(event) => { if (pending.current) event.preventDefault(); }}
      onClose={() => setRemoving(undefined)}>
      <div className="dialog-heading"><h2 id="reserve-remove-title" ref={removeHeading} tabIndex={-1}>Удалить выпуск из резерва?</h2></div>
      <p id="reserve-remove-description">
        {removing && <>«{removing.material.title}» · {publicationLabel(removing.platform_key, removing.publication_method, removing.platform.label)}. </>}
        Материал и текст для площадки останутся в Studio.
      </p>
      {removeError && <p className="form-error" role="alert">{removeError}</p>}
      <div className="form-actions">
        <Button variant="ghost" disabled={busy} onClick={() => removeDialog.current?.close()}>Отмена</Button>
        <Button variant="outline" className="border-destructive text-destructive" disabled={busy || !removing}
          onClick={confirmRemoval}>{busy ? "Удаляем…" : "Удалить выпуск"}</Button>
      </div>
    </dialog>
    <DragOverlay>
      {(source) => {
        const entry = latest.find((item) => String(item.id) === String(source.id));
        return entry ? <SchedulePublicationCard entry={entry} variant="overlay"
          dragRef={() => undefined} handleRef={() => undefined} /> : null;
      }}
    </DragOverlay>
  </DragDropProvider>;
}
