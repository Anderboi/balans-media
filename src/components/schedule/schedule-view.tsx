"use client";

import { useContext } from "react";
import { ScheduleZone } from "./zone";
import { zoneLabel } from "@/lib/workspace-settings";
import { DragDropProvider, DragOverlay, KeyboardSensor, useDraggable, useDroppable } from "@dnd-kit/react";
import { Archive, ChevronLeft, ChevronRight, SlidersHorizontal, Layers, CalendarRange, CalendarDays, Check, FileText, History, List, Pencil, Pin, PinOff, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { movePublicationGroup, moveScheduleEntry, removeReserveEntry, saveScheduleTemplate, setPublicationPin } from "@/app/studio/schedule-actions";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { displayDate, isPastPublicationDate, shiftDate, weekStart, type Publication, type PublicationEntry } from "@/lib/publications";
import { publicationLabel } from "@/lib/publication-methods";
import type { GroupMoveResult } from "@/lib/publication-group";
import { canFillSlot, dayCompletion, filterCounts, filterTargets, matchesFilter, slotCompletion, weekCompletion, type ScheduleFilter, type ScheduleTarget } from "@/lib/schedule-completion";
import {
  applyGroupMoveResult, defaultGroupSelection, groupByMaterial, groupDragId, groupMoveErrorMessage,
  groupPlanReasonLabel, groupReserveEntries, groupSelectionCanSubmit, groupTargetOptions,
  materialGroup, planGroupAssignment, planGroupSelection, releaseCountLabel, reserveSummary,
  returnableReleaseIds, type GroupTargetOption, type MaterialGroup,
} from "@/lib/schedule-grouping";
import { previewSchedule, type SchedulePreview } from "@/lib/schedule-preview";
import { fitsSlot, slotTargets, weekdays, type ScheduleSlot } from "@/lib/schedule-template";
import { formats, type Platform } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { ScheduleActionMenu, type ScheduleMenuAction } from "./schedule-action-menu";
import { ScheduleAutofillDialog } from "./schedule-autofill-dialog";
import { agendaGroups } from "@/lib/today";
import { PlatformLabel } from "@/components/ui/platform-label";
import { ScheduleControls } from "./schedule-controls";
import { allReleases, filteredSlots, linkedScheduleTarget, matchesRelease, scheduleHref, type ScheduleFilters } from "@/lib/schedule-month";
import { ScheduleHistoryDialog } from "./schedule-history-dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { scheduleDaysToShow, selectedScheduleDay } from "@/lib/schedule-display";
import { ScheduleDay } from "./schedule-day";
import { scheduleSlotCategory } from "./schedule-content-category";
import { useScheduleEditing } from "./schedule-editing";
import { MarkPublishedDialog } from "./mark-published-dialog";
import { ScheduleGroupCard } from "./schedule-group-card";
import { SchedulePlanningDialog } from "./schedule-planning-dialog";
import { SchedulePublicationCard } from "./schedule-publication-card";
import { SchedulePublicationDialog, type RegistrationSlot } from "./schedule-publication-dialog";
import { ScheduleQuickMaterialDialog, type QuickMaterialSlot } from "./schedule-quick-material-dialog";
import { ScheduleReadyVideoDialog, type ReadyVideoSlot } from "./schedule-ready-video-dialog";
import { ScheduleReleaseRow } from "./schedule-release-row";
import { ScheduleReserve } from "./schedule-reserve";
import { ScheduleReservePicker, type ReserveMaterialOption } from "./schedule-reserve-picker";
import { matchesScheduleSearch } from "./schedule-search";
import { ScheduleSlot as ScheduleSlotCard } from "./schedule-slot";
import { ScheduleSlotDetails } from "./schedule-slot-details";
import { ScheduleSlotPicker } from "./schedule-slot-picker";
import { TemplateEditor } from "./template-editor";

const shortDate = { day: "numeric", month: "short" } as const;
type Template = { slots: ScheduleSlot[]; revision: number; effectiveFrom: string | null };
const reserveTarget = "schedule:reserve";
const filterLabels: Record<ScheduleFilter, string> = { all: "Все", need: "Нужно назначить", assigned: "Заполненные" };
const scheduleKeyboard = KeyboardSensor.configure({ offset: 36 });
const targetKey = (date: string, slotId: string) => `${date}:${slotId}`;
const targetOptionKey = (option: GroupTargetOption) => targetKey(option.target.date, option.target.slot.id);

type PickerState = { itemId: string; releaseIds: string[]; isMove: boolean };
type SlotReference = { slotId: string; date: string };
type ScheduleMessage = { text: string; error?: boolean; destination?: SlotReference };
type MoveGroup = (userId: string, input: unknown) => Promise<GroupMoveResult>;

function preservePin(saved: Publication, previous?: Publication) {
  const samePlan = previous && saved.status === "scheduled" && saved.scheduled_on === previous.scheduled_on
    && saved.scheduled_time === previous.scheduled_time && saved.schedule_slot === previous.schedule_slot
    && saved.publication_method === previous.publication_method;
  return {
    ...saved,
    platform_deferred: saved.platform_deferred ?? Boolean(samePlan && previous.platform_deferred),
    is_pinned: saved.status === "scheduled" && (saved.is_pinned ?? Boolean(previous?.is_pinned)),
  };
}

function DraggableCard({ entry, disabled, actions }: {
  entry: PublicationEntry;
  disabled: boolean;
  actions?: ScheduleMenuAction[];
}) {
  const { ref, handleRef, isDragging } = useDraggable({ id: entry.id, disabled });
  return <SchedulePublicationCard entry={entry} variant="outside" dragRef={ref} handleRef={handleRef}
    isDragging={isDragging} disabled={disabled} actions={actions} showCategory />;
}

function DraggableGroupCard({ group, dragId, variant, disabled, primaryAction, menu, individuals, pinAction }: {
  group: MaterialGroup;
  dragId: string;
  variant: "reserve" | "nested";
  disabled: boolean;
  primaryAction?: ReactNode;
  menu?: ScheduleMenuAction[];
  individuals?: ReactNode;
  pinAction?: (release: PublicationEntry) => ScheduleMenuAction;
}) {
  const { ref, handleRef, isDragging } = useDraggable({
    id: dragId,
    disabled: disabled || group.movable.length === 0,
  });
  // Without a handle, dnd-kit marks the entire card and its links as disabled.
  return <ScheduleGroupCard group={group} variant={variant}
    dragRef={group.movable.length > 0 ? ref : undefined} handleRef={handleRef}
    isDragging={isDragging} disabled={disabled} primaryAction={primaryAction} menu={menu}
    individuals={individuals} pinAction={pinAction} />;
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

function MissedScheduleGroup({ group, zone, disabled, onPublish, onChoose, onReturn }: {
  group: PublicationEntry[];
  zone: string;
  disabled: boolean;
  onPublish: (entries: PublicationEntry[]) => void;
  onChoose: (itemId: string, ids: string[], trigger: HTMLButtonElement) => void;
  onReturn: (itemId: string, ids: string[]) => void;
}) {
  const first = group[0];
  const ids = group.map(({ id }) => id);
  return <li className="py-3">
    <Link href={`/studio/${first.item_id}`} className="break-words font-medium hover:underline">{first.material.title}</Link>
    <p className="muted text-sm">
      {displayDate(first.scheduled_on!, shortDate)}
      {first.scheduled_time && ` · ${first.scheduled_time.slice(0, 5)} ${zone}`}
    </p>
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
      {group.map((entry) => <PlatformLabel key={entry.id} platformKey={entry.platform_key}
        label={publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label)} />)}
    </div>
    {ids.length <= 20 && <div className="mt-2 flex flex-wrap gap-2">
      <Button variant="outline" disabled={disabled} aria-haspopup="dialog" onClick={() => onPublish(group)}>Отметить выход</Button>
      <Button variant="outline" disabled={disabled} aria-haspopup="dialog"
        id={"move-missed-" + [...ids].sort()[0]} onClick={(event) => onChoose(first.item_id, ids, event.currentTarget)}>Выбрать слот</Button>
      <Button variant="ghost" disabled={disabled} onClick={() => onReturn(first.item_id, ids)}>В резерв</Button>
    </div>}
    {ids.length > 1 && <details className="mt-1">
      <summary className="cursor-pointer py-2 text-sm text-muted-foreground">Отдельные выпуски</summary>
      <div className="space-y-2">
        {group.map((entry) => <ScheduleReleaseRow key={entry.id} entry={entry} actions={[
          { label: "Отметить выход", icon: Check, disabled, opensDialog: true, onSelect: () => onPublish([entry]) },
          { label: "Выбрать слот", icon: CalendarDays, disabled, opensDialog: true, onSelect: (trigger) => onChoose(entry.item_id, [entry.id], trigger) },
          { label: "В резерв", icon: Archive, disabled, onSelect: () => onReturn(entry.item_id, [entry.id]) },
        ]} />)}
      </div>
    </details>}
    {ids.length === 1 && first.is_pinned && <p className="mt-1 text-xs text-muted-foreground">Закреплено</p>}
  </li>;
}

export function ScheduleView({ calendar = false, focusDate, focusSlot, initialFilters = allReleases, userId, entries, start, today, failed, template, editFrom, editTemplate, platforms, moveGroup = movePublicationGroup }: {
  userId: string; entries: PublicationEntry[]; start: string; today: string; failed: boolean;
  calendar?: boolean; focusDate?: string; focusSlot?: string; initialFilters?: ScheduleFilters;
  template: Template; editTemplate: Template; editFrom: string; platforms: Platform[];
  /** Test seam for controlled previews; production uses the atomic server action. */
  moveGroup?: MoveGroup;
}) {
  const zone = zoneLabel(useContext(ScheduleZone));
  const router = useRouter();
  const [savedTemplate, setSavedTemplate] = useState<Template>();
  const currentTemplate = savedTemplate && savedTemplate.revision > template.revision ? savedTemplate : template;
  const { editing, setEditing, busy, setBusy } = useScheduleEditing();
  const editingVersion = editFrom === start ? currentTemplate : editTemplate;
  const linkedTarget = linkedScheduleTarget(focusDate, focusSlot, start, filteredSlots(template.slots, initialFilters));
  const mobile = useIsMobile();
  const [weekly, setWeekly] = useState(calendar && !focusSlot);
  const [requestedDay, setRequestedDay] = useState(focusDate ?? (start === weekStart(today) ? today : start));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const board = weekly && !mobile && !editing;
  const [selectedSlot, setSelectedSlot] = useState<SlotReference | undefined>(linkedTarget);
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const shouldScrollDetails = useRef(false);
  const desktopDetailsRef = useRef<HTMLDivElement>(null);
  const mobileDetailsRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<SchedulePreview>();
  const [updates, setUpdates] = useState<Record<string, Publication>>({});
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [moving, setMoving] = useState<string>();
  const [picker, setPicker] = useState<PickerState>();
  const [pickerTarget, setPickerTarget] = useState("");
  const [pickerSelected, setPickerSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [reserveOpen, setReserveOpen] = useState(false);
  const [reserveQuery, setReserveQuery] = useState("");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [assigning, setAssigning] = useState<SlotReference>();
  const [assignmentChoice, setAssignmentChoice] = useState("");
  const [assignmentSelected, setAssignmentSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [confirming, setConfirming] = useState<{ itemId: string; target: ScheduleTarget }>();
  const [confirmSelected, setConfirmSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [confirmError, setConfirmError] = useState("");
  const [scope, setScope] = useState(initialFilters);
  const scoped = Boolean(scope.platform || scope.format);
  const [filter, setFilter] = useState<ScheduleFilter>("all");
  const filterBeforeDrag = useRef<ScheduleFilter | undefined>(undefined);
  const [dragFilterNote, setDragFilterNote] = useState(false);
  const [publishing, setPublishing] = useState<PublicationEntry[]>();
  const [registration, setRegistration] = useState<{ target?: RegistrationSlot }>();
  const [readyVideo, setReadyVideo] = useState<ReadyVideoSlot>();
  const [quickMaterial, setQuickMaterial] = useState<QuickMaterialSlot>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [autofill, setAutofill] = useState<boolean | "missed">(false);
  const [message, setMessage] = useState<ScheduleMessage>();
  const [jumpTarget, setJumpTarget] = useState<SlotReference | undefined>(linkedTarget);
  const [removing, setRemoving] = useState<PublicationEntry>();
  const [removeError, setRemoveError] = useState("");
  const pending = useRef(false);
  const groupTrigger = useRef<HTMLButtonElement>(null);
  const reserveTrigger = useRef<HTMLButtonElement>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const removeHeading = useRef<HTMLHeadingElement>(null);
  const confirmHeading = useRef<HTMLHeadingElement>(null);
  const reserveHeading = useRef<HTMLHeadingElement>(null);
  const confirmed = entries.filter(({ id }) => !removed.has(id))
    .map((entry) => updates[entry.id]?.revision > entry.revision ? { ...entry, ...updates[entry.id] } : entry);
  const latest = previewSchedule(confirmed, preview);
  const shown = scoped ? latest.filter((entry) => matchesRelease(entry, scope)) : latest;
  const missed = start === weekStart(today) ? latest.filter((entry) =>
    entry.status === "scheduled" && entry.scheduled_on && entry.scheduled_on < today) : [];
  const reserve = shown.filter((entry) => entry.status === "reserve");
  const reserveGroups = groupReserveEntries(reserve);
  const reserveCount = reserveSummary(reserveGroups.length, reserve.length);
  const days = [...new Set(Array.from({ length: 7 }, (_, index) => shiftDate(start, index)))];
  const targets: ScheduleTarget[] = filteredSlots(currentTemplate.slots, scope).flatMap((slot) => days[slot.day] ? [{ slot, date: days[slot.day] }] : [])
    .sort((a, b) => a.date.localeCompare(b.date) || a.slot.time.localeCompare(b.slot.time));
  const week = weekCompletion(targets, latest);
  const weekEnd = shiftDate(start, 6);
  const scheduledReleaseCount = shown.filter(({ status, scheduled_on }) =>
    status === "scheduled" && scheduled_on && scheduled_on >= start && scheduled_on <= weekEnd).length;
  const counts = filterCounts(targets, latest, today);
  const platformLabels = new Map(platforms.map(({ key, label }) => [key, label]));
  const platformName = (key: string) => platformLabels.get(key) ?? key;
  const releaseLabel = (entry: PublicationEntry) => publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label);
  const matchingReserveGroups = reserveGroups.filter((group) =>
    matchesScheduleSearch(reserveQuery, [group.title, ...group.releases.map(releaseLabel)]));

  const slotGroups = new Map<string, MaterialGroup[]>();
  const groupsByDragId = new Map<string, { group: MaterialGroup; target?: ScheduleTarget }>();
  for (const group of reserveGroups) {
    groupsByDragId.set(groupDragId("reserve", group.itemId), { group });
  }
  for (const target of targets) {
    const groups = groupByMaterial(slotCompletion(target.slot, target.date, latest).entries);
    slotGroups.set(targetKey(target.date, target.slot.id), groups);
    for (const group of groups) {
      groupsByDragId.set(groupDragId("slot", group.itemId, target.date, target.slot.id), { group, target });
    }
  }

  const visibleDays = days.flatMap((day, index) => {
    const past = isPastPublicationDate(day, today);
    const dayTargets = targets.filter((target) => target.date === day);
    const completion = dayCompletion(dayTargets, latest);
    const visibleTargets = filterTargets(dayTargets, latest, filter, today);
    const dayEntries = shown.filter((entry) => (entry.scheduled_on ?? entry.published_on) === day && entry.status !== "reserve");
    const outside = dayEntries.filter((entry) => !dayTargets.some(({ slot }) => slot.id === entry.schedule_slot
      && fitsSlot(slot, day, entry.material.format, entry.platform_key, entry.publication_method ?? null)));
    const visibleOutside = filter === "all" ? outside : [];
    if ((filter !== "all" || scoped) && !visibleTargets.length && !visibleOutside.length) return [];
    return [{ day, index, past, completion, dayTargets, visibleTargets, visibleOutside }];
  });

  const matches = visibleDays.map(({ day }) => day);
  const selectedDay = selectedScheduleDay(days, requestedDay, matches);
  const displayedDates = scheduleDaysToShow(days, selectedDay, mobile ? "day" : board ? "week" : "list", Boolean(moving));
  const displayedDays = displayedDates.flatMap((day) => {
    const row = visibleDays.find(item => item.day === day);
    return row ? [row] : [];
  });
  const selectedTarget = selectedSlot
    ? targets.find(({ slot, date }) => slot.id === selectedSlot.slotId && date === selectedSlot.date)
    : undefined;
  if (selectedSlot && !selectedTarget) setSelectedSlot(undefined);
  const assigningTarget = assigning
    ? targets.find(({ slot, date }) => slot.id === assigning.slotId && date === assigning.date)
    : undefined;
  if (assigning && !assigningTarget) { setAssigning(undefined); setAssignmentChoice(""); }
  const selectedEntries = selectedTarget ? entriesForTarget(selectedTarget) : [];
  const selectedPlatforms = selectedTarget ? slotTargets(selectedTarget.slot).map(({ platformKey, method }) => ({
    key: platformKey,
    label: publicationLabel(platformKey, method, platformName(platformKey)),
  })) : [];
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

  const pickerReleases = picker ? latest.filter((entry) => entry.item_id === picker.itemId) : [];
  const pickerOptions: GroupTargetOption[] = picker ? groupTargetOptions({
    targets,
    releases: pickerReleases,
    selectedIds: picker.releaseIds,
    today,
    entries: latest,
  }) : [];
  const pickerOption = pickerOptions.find((option) => targetOptionKey(option) === pickerTarget);
  const assignmentOptions: ReserveMaterialOption[] = assigningTarget ? reserveGroups.flatMap((group) => {
    const releases = latest.filter((entry) => entry.item_id === group.itemId);
    const assignment = planGroupAssignment({
      group, releases, slot: assigningTarget.slot, date: assigningTarget.date, today, entries: latest,
    });
    if (!assignment.assignable.length) return [];
    return [{
      group,
      assignment,
      freeLabels: [...new Set(assignment.assignable.map((release) => releaseLabel(release)))],
    }];
  }) : [];
  const assignmentOption = assignmentOptions.find((option) => option.group.itemId === assignmentChoice);
  const pickerTitle = pickerReleases[0]?.material.title;
  const planningTarget = picker ? pickerOption?.target : assigningTarget;
  const planningItemId = picker?.itemId ?? assignmentOption?.group.itemId;
  const planningChoice = picker ? pickerOption?.assignment : assignmentOption?.assignment;
  const planningSelected = picker ? pickerSelected : assignmentSelected;
  const plannedReleases = planningChoice?.assignable.filter(({ id }) => planningSelected.has(id)) ?? [];
  const planningCount = plannedReleases.length;
  const canPlan = groupSelectionCanSubmit(plannedReleases);
  const planningAction = picker?.isMove ? "Перенести" : "Назначить";

  const confirmGroup = confirming ? materialGroup(latest, confirming.itemId) : undefined;
  const confirmPlan = confirming && confirmGroup ? planGroupAssignment({
    group: confirmGroup,
    releases: latest.filter((entry) => entry.item_id === confirming.itemId),
    slot: confirming.target.slot,
    date: confirming.target.date,
    today,
    entries: latest,
  }) : undefined;
  const confirmCompatibleSelected = confirmPlan?.assignable.filter((release) => confirmSelected.has(release.id)) ?? [];
  const confirmSelectedPlatforms = new Set(confirmCompatibleSelected.map((release) => release.platform_key));
  const confirmCanSubmit = confirmCompatibleSelected.length > 0 && groupSelectionCanSubmit(confirmCompatibleSelected);

  useEffect(() => {
    if (!jumpTarget) return;
    const frame = requestAnimationFrame(() => {
      const slot = document.getElementById("schedule-slot-" + jumpTarget.slotId);
      slot?.focus({ preventScroll: true });
      slot?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      setJumpTarget(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [jumpTarget]);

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

  useEffect(() => {
    const dialog = confirmDialog.current;
    if (!dialog) return;
    if (confirming && !dialog.open) dialog.showModal();
    if (!confirming && dialog.open) dialog.close();
  }, [confirming]);

  useEffect(() => {
    if (confirming) confirmHeading.current?.focus();
  }, [confirming]);

  async function perform(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage(undefined);
    try { await action(); }
    catch { setMessage({ text: "Не удалось сохранить изменения.", error: true }); }
    finally { setPreview(undefined); pending.current = false; setBusy(false); }
  }

  async function performGroup(action: () => Promise<void>, inDialog: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage(undefined);
    try { await action(); }
    catch {
      const text = "Не удалось сохранить изменения выпусков. Проверьте соединение и повторите.";
      if (inDialog) setConfirmError(text);
      else setMessage({ text, error: true });
    }
    finally { setPreview(undefined); pending.current = false; setBusy(false); }
  }

  function failGroup(text: string, inDialog: boolean) {
    if (inDialog) setConfirmError(text);
    else setMessage({ text, error: true });
  }

  function move(entry: PublicationEntry, target: ScheduleTarget | null) {
    if (target && !canFill(target, entry)) return;
    void perform(async () => {
      if (!target) setPreview({ kind: "reserve", releases: [entry] });
      const result = await moveScheduleEntry(userId, {
        id: entry.id, revision: entry.revision, templateRevision: currentTemplate.revision,
        target: target && { date: target.date, slot: target.slot.id },
      });
      if ("error" in result) { setMessage({ text: result.error, error: true }); return; }
      setUpdates((current) => ({ ...current, [entry.id]: preservePin(result.data, entry) }));
      setPicker(undefined);
      setPickerTarget("");
      setPickerSelected(new Set());
      setAssigning(undefined);
      setAssignmentChoice("");
      setAssignmentSelected(new Set());
      if (target) reportPlacement("Перенесено на " + placementTime(target), [releaseLabel(entry)], target);
      else setMessage({ text: "Выпуск возвращён в резерв." });
    });
  }

  function submitGroup(itemId: string, target: ScheduleTarget | null, ids: string[]) {
    const inDialog = Boolean(confirming);
    if (ids.length > 20) {
      failGroup("За одну операцию можно перенести не более 20 выпусков. Выберите подмножество.", inDialog);
      return;
    }
    const publications = ids
      .map((id) => latest.find((entry) => entry.id === id))
      .filter((entry): entry is PublicationEntry => Boolean(entry));
    if (!ids.length || publications.length !== ids.length) {
      failGroup("Некоторые выпуски не найдены. Обновите график и повторите.", inDialog);
      return;
    }
    if (publications.some((entry) => entry.status === "published")) {
      failGroup("Опубликованный выпуск нельзя перенести или вернуть в резерв.", inDialog);
      return;
    }
    const publishedCount = latest.filter((entry) => entry.item_id === itemId && entry.status === "published").length;
    void performGroup(async () => {
      if (inDialog) setConfirmError("");
      if (!target) setPreview({ kind: "reserve", releases: publications });
      const result = await moveGroup(userId, {
        publications: publications.map(({ id, revision }) => ({ id, revision })),
        target: target ? { date: target.date, slot: target.slot.id } : null,
        templateRevision: target ? currentTemplate.revision : null,
      });
      // Earlier versions of the move RPC do not include the pin in their response.
      const saved = "data" in result ? { data: result.data.map((release) =>
        preservePin(release, publications.find(({ id }) => id === release.id))) } : result;
      const outcome = applyGroupMoveResult(updates, saved);
      if (outcome.error) {
        const text = groupMoveErrorMessage(outcome.error, platformName);
        failGroup(text, inDialog);
        if (outcome.error.code === "template_changed" || outcome.error.code === "release_changed"
          || ((picker || assigning) && outcome.error.code === "position_occupied")) {
          router.refresh();
          failGroup(`${text} Данные обновляются — повторите действие.`, inDialog);
        }
        return;
      }
      setUpdates(outcome.updates);
      setConfirming(undefined);
      setConfirmSelected(new Set());
      setConfirmError("");
      setPicker(undefined);
      setPickerTarget("");
      setPickerSelected(new Set());
      setAssigning(undefined);
      setAssignmentChoice("");
      setAssignmentSelected(new Set());
      if (picker || assigning) focusPlanningTrigger();
      if (target) {
        reportPlacement("Назначено " + releaseCountLabel(publications.length) + " на " + placementTime(target),
          publications.map(releaseLabel), target);
      } else {
        setMessage({ text: `Возвращено в резерв: ${releaseCountLabel(publications.length)}.${publishedCount ? " Опубликованные выпуски остались в графике." : ""}` });
      }
    }, inDialog);
  }

  function requestGroupMove(itemId: string, target: ScheduleTarget, selectedIds: string[]) {
    const releases = latest.filter((entry) => entry.item_id === itemId);
    const plan = planGroupSelection({
      releases, selectedIds, slot: target.slot, date: target.date, today, entries: latest,
    });
    if (plan.fullMatch) {
      void submitGroup(itemId, target, plan.assignable.map((release) => release.id));
      return;
    }
    if (!plan.assignable.length && plan.already.length) {
      setPicker(undefined);
      setPickerTarget("");
      setPickerSelected(new Set());
      setMessage({ text: "Выбранные выпуски уже назначены на этот слот." });
      return;
    }
    const selected = plan.assignable.filter((release) => selectedIds.includes(release.id)).map((release) => release.id);
    openConfirm(itemId, target, selected.length ? selected : defaultGroupSelection(plan));
  }

  function openConfirm(itemId: string, target: ScheduleTarget, selectedIds: string[]) {
    setConfirming({ itemId, target });
    setConfirmSelected(new Set(selectedIds));
    setConfirmError("");
    setPicker(undefined);
    setPickerTarget("");
    setPickerSelected(new Set());
    setAssigning(undefined);
    setAssignmentChoice("");
    setAssignmentSelected(new Set());
  }

  function closeConfirm() {
    confirmDialog.current?.close();
  }

  function toggleConfirmRelease(id: string) {
    setConfirmSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) { next.delete(id); return next; }
      const release = confirmPlan?.assignable.find((candidate) => candidate.id === id);
      if (!release) return current;
      const duplicate = confirmPlan?.assignable.some((candidate) => candidate.id !== id
        && next.has(candidate.id) && candidate.platform_key === release.platform_key);
      if (duplicate) return current;
      next.add(id);
      return next;
    });
  }

  function confirmSelectedGroup() {
    if (!confirming || !confirmPlan) return;
    const selected = confirmPlan.assignable.filter((release) => confirmSelected.has(release.id));
    if (!selected.length || !groupSelectionCanSubmit(selected)) return;
    void submitGroup(confirming.itemId, confirming.target, selected.map((release) => release.id));
  }

  function openPicker(itemId: string, releaseIds: string[], trigger: HTMLButtonElement) {
    if (!releaseIds.length) return;
    groupTrigger.current = trigger ?? null;
    const isMove = latest.some((entry) => entry.status === "scheduled" && releaseIds.includes(entry.id));
    setPicker({ itemId, releaseIds, isMove });
    setPickerTarget("");
    setPickerSelected(new Set());
    setAssigning(undefined);
    setAssignmentChoice("");
    setAssignmentSelected(new Set());
    setMessage(undefined);
  }

  // A link from Today opens the same slot picker as the missed group, without saving anything.
  const openMissedPicker = useEffectEvent((id: string) => {
    const group = agendaGroups(missed).find((rows) => rows.some((entry) => entry.id === id));
    const trigger = document.getElementById("move-missed-" + id);
    if (group && trigger instanceof HTMLButtonElement && !trigger.disabled) {
      openPicker(group[0].item_id, group.map((entry) => entry.id), trigger);
    }
  });

  useEffect(() => {
    function openSection() {
      const move = location.hash.match(/^#move-missed-([a-f0-9-]+)$/i);
      if (location.hash === "#schedule-missed" || move) {
        const block = document.querySelector<HTMLDetailsElement>("#schedule-missed");
        if (block) {
          block.open = true;
          block.querySelector("summary")?.focus({ preventScroll: true });
          block.scrollIntoView({ block: "start" });
          if (move) openMissedPicker(move[1]);
        }
      }
      if (/^#schedule-day-\d{4}-\d{2}-\d{2}$/.test(location.hash)) {
        const day = location.hash.slice("#schedule-day-".length);
        setRequestedDay(day);
        setWeekly(false);
        requestAnimationFrame(() => document.getElementById("schedule-day-" + day)?.focus({ preventScroll: true }));
      }
      if (location.hash === "#schedule-reserve" && reserveTrigger.current?.getClientRects().length) setReserveOpen(true);
    }
    openSection();
    window.addEventListener("hashchange", openSection);
    return () => window.removeEventListener("hashchange", openSection);
  }, []);

  function choosePickerTarget(value: string) {
    setMessage(undefined);
    setPickerTarget(value);
    const option = pickerOptions.find((candidate) => targetOptionKey(candidate) === value);
    setPickerSelected(new Set(option ? defaultGroupSelection(option.assignment) : []));
  }

  function togglePickerRelease(id: string) {
    setPickerSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function pickAssignmentMaterial(itemId: string) {
    setMessage(undefined);
    setAssignmentChoice(itemId);
    const option = assignmentOptions.find((candidate) => candidate.group.itemId === itemId);
    setAssignmentSelected(new Set(option ? defaultGroupSelection(option.assignment) : []));
  }

  function toggleAssignmentRelease(id: string) {
    setAssignmentSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function confirmPlanning() {
    if (!planningItemId || !planningTarget || !canPlan) return;
    submitGroup(planningItemId, planningTarget, plannedReleases.map(({ id }) => id));
  }

  function toggleExpanded(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openRemove(entry: PublicationEntry) {
    setRemoving(entry);
    setRemoveError("");
    removeDialog.current?.showModal();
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

  function canFill(target: ScheduleTarget, entry: PublicationEntry) {
    return canFillSlot(target, entry, latest, today);
  }

  function applyFilter(next: ScheduleFilter) {
    setFilter(next);
    setPicker(undefined);
    setPickerTarget("");
    setPickerSelected(new Set());
    setAssigning(undefined);
    setAssignmentChoice("");
    setAssignmentSelected(new Set());
  }

  function closePlanning() {
    setPicker(undefined);
    setPickerTarget("");
    setPickerSelected(new Set());
    setAssigning(undefined);
    setAssignmentChoice("");
    setAssignmentSelected(new Set());
  }

  function focusPlanningTrigger() {
    const trigger = groupTrigger.current;
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      else if (reserveOpen) reserveHeading.current?.focus({ preventScroll: true });
    });
  }

  function dismissPlanning() {
    closePlanning();
    focusPlanningTrigger();
  }

  function closeReserve() {
    setReserveOpen(false);
    requestAnimationFrame(() => reserveTrigger.current?.focus({ preventScroll: true }));
  }

  function openAssignment(slotId: string, date: string, trigger: HTMLButtonElement) {
    closePlanning();
    groupTrigger.current = trigger;
    setAssigning({ slotId, date });
    setMessage(undefined);
  }

  function openQuickMaterial(target: ScheduleTarget) {
    const slot = currentTemplate.slots.find(({ id }) => id === target.slot.id);
    if (!slot) return;
    const free = slotCompletion(slot, target.date, latest).freePlatforms;
    const options = slotTargets(slot).filter(({ platformKey }) => free.includes(platformKey));
    if (!options.length) return;
    setQuickMaterial({
      slot, date: target.date, revision: currentTemplate.revision,
      platforms: options.map(({ platformKey, method }) => ({
        key: platformKey, label: publicationLabel(platformKey, method, platformName(platformKey)),
      })),
    });
  }

  function placementTime(target: ScheduleTarget) {
    return displayDate(target.date, shortDate) + " · " + target.slot.time + " " + zone;
  }

  function reportPlacement(text: string, labels: string[], target?: ScheduleTarget) {
    setMessage({
      text: labels.length ? text + " · " + [...new Set(labels)].join(", ") + "." : text + ".",
      destination: target ? { slotId: target.slot.id, date: target.date } : undefined,
    });
  }

  function showInSchedule(destination: SlotReference) {
    const target = targets.find(({ slot, date }) => slot.id === destination.slotId && date === destination.date);
    if (!target) return;
    if (!matchesFilter(target, latest, filter, today)) applyFilter("all");
    setReserveOpen(false);
    setMessage(undefined);
    clearDetails();
    setRequestedDay(destination.date);
    setJumpTarget(destination);
  }

  function clearDetails() {
    setSelectedSlot(undefined);
    shouldScrollDetails.current = false;
    detailsTrigger.current = null;
  }

  function closeDetails() {
    const trigger = detailsTrigger.current;
    clearDetails();
    const slot = selectedSlot && document.getElementById("schedule-slot-" + selectedSlot.slotId);
    (trigger?.isConnected ? trigger : slot)?.focus();
  }

  function selectSlot(slotId: string, date: string, trigger: HTMLButtonElement) {
    if (selectedSlot?.slotId === slotId && selectedSlot.date === date) {
      closeDetails();
      return;
    }
    if (board) {
      setRequestedDay(date);
      setWeekly(false);
    }
    detailsTrigger.current = trigger;
    shouldScrollDetails.current = true;
    setSelectedSlot({ slotId, date });
  }

  function pinAction(release: PublicationEntry): ScheduleMenuAction {
    const pinned = !release.is_pinned;
    return {
      label: pinned ? "Закрепить" : "Снять закрепление",
      icon: pinned ? Pin : PinOff,
      disabled: busy || editing || Boolean(moving),
      onSelect: () => void perform(async () => {
        setPreview({ kind: "pin", release, pinned });
        const result = await setPublicationPin(userId, { id: release.id, revision: release.revision, pinned });
        if ("error" in result) {
          setMessage({ text: result.error, error: true });
          router.refresh();
          return;
        }
        setUpdates((current) => ({ ...current, [release.id]: result.data }));
        setMessage({ text: pinned ? "Выпуск закреплён." : "Закрепление снято." });
      }),
    };
  }

  function releaseActions(release: PublicationEntry): ScheduleMenuAction[] | undefined {
    if (release.status === "published") return;
    const disabled = busy || editing;
    const chooseSlot = {
      label: "Выбрать слот", icon: CalendarDays, disabled, opensDialog: true,
      onSelect: (trigger: HTMLButtonElement) => openPicker(release.item_id, [release.id], trigger),
    };
    if (release.status === "scheduled") return [
      pinAction(release),
      chooseSlot,
      { label: "Вернуть в резерв", icon: Archive, disabled, onSelect: () => submitGroup(release.item_id, null, [release.id]) },
    ];
    const platform = encodeURIComponent(release.platform_key);
    return [
      chooseSlot,
      { label: "Редактировать", icon: Pencil, href: `/studio/${release.item_id}?platform=${platform}#variant-${platform}` },
      { label: "Удалить выпуск из резерва", icon: Trash2, disabled: busy || Boolean(moving),
        destructive: true, opensDialog: true, onSelect: () => openRemove(release) },
    ];
  }

  function releaseRow(release: PublicationEntry) {
    return <ScheduleReleaseRow key={release.id} entry={release} actions={releaseActions(release)} />;
  }

  function reserveGroupCard(group: MaterialGroup, inDrawer = false) {
    const dragId = groupDragId("reserve", group.itemId);
    const disabled = busy || editing;
    const isExpanded = expanded.has(dragId);
    const content = {
      group, disabled, variant: "reserve" as const,
      primaryAction: <Button variant="outline" disabled={disabled || !group.movable.length} aria-haspopup="dialog"
        onClick={(event) => openPicker(group.itemId, group.movable.map((release) => release.id), event.currentTarget)}>
        Назначить
      </Button>,
      menu: [
        { label: "Открыть материал", icon: FileText, href: `/studio/${group.itemId}` },
        { label: isExpanded ? "Скрыть выпуски" : "Отдельные выпуски", icon: List, disabled,
          onSelect: () => toggleExpanded(dragId) },
      ] satisfies ScheduleMenuAction[],
      individuals: isExpanded ? group.releases.map((release) => releaseRow(release)) : undefined,
    };
    return inDrawer ? <ScheduleGroupCard key={dragId} {...content} /> : <DraggableGroupCard key={dragId} dragId={dragId} {...content} />;
  }

  function slotGroupCard(group: MaterialGroup, target: ScheduleTarget) {
    const dragId = groupDragId("slot", group.itemId, target.date, target.slot.id);
    const disabled = busy || editing;
    const isExpanded = expanded.has(dragId);
    const scheduledIds = group.scheduled.map((release) => release.id);
    return <DraggableGroupCard key={dragId} group={group} dragId={dragId} variant="nested" disabled={disabled} pinAction={pinAction}
      menu={group.allPublished ? undefined : [
        ...(group.scheduled.length ? [{ label: "Отметить опубликованным", icon: Check, opensDialog: true,
          disabled: disabled || Boolean(moving), onSelect: () => setPublishing(group.scheduled) }] : []),
        { label: "Открыть материал", icon: FileText, href: `/studio/${group.itemId}` },
        { label: "Выбрать другой слот", icon: CalendarDays, disabled: disabled || !group.movable.length, opensDialog: true,
          onSelect: (trigger) => openPicker(group.itemId, group.movable.map((release) => release.id), trigger) },
        { label: "Вернуть в резерв", icon: Archive, disabled: disabled || !scheduledIds.length,
          onSelect: () => submitGroup(group.itemId, null, scheduledIds) },
        { label: isExpanded ? "Скрыть выпуски" : "Отдельные выпуски", icon: List, disabled,
          onSelect: () => toggleExpanded(dragId) },
      ]}
      individuals={isExpanded && !group.allPublished ? group.releases.map((release) => releaseRow(release)) : undefined}
    />;
  }

  function outsideCard(entry: PublicationEntry) {
    const disabled = busy || editing || entry.status === "published";
    const platform = encodeURIComponent(entry.platform_key);
    return <DraggableCard key={entry.id} entry={entry} disabled={disabled}
      actions={entry.status === "published" ? undefined : [
        { label: "Отметить опубликованным", icon: Check, disabled, opensDialog: true, onSelect: () => setPublishing([entry]) },
        { label: "Уточнить способ", icon: Pencil, href: `/studio/${entry.item_id}?platform=${platform}#publication-${platform}` },
        { label: "Выбрать слот", icon: CalendarDays, disabled, opensDialog: true,
          onSelect: (trigger) => openPicker(entry.item_id, [entry.id], trigger) },
        ...(entry.status === "scheduled"
          ? [pinAction(entry), { label: "Вернуть в резерв", icon: Archive, disabled, onSelect: () => move(entry, null) }] : []),
      ]}
    />;
  }

  const destination = message?.destination;
  const assignmentFeedback = message && destination
    && targets.some(({ slot, date }) => slot.id === destination.slotId && date === destination.date) ? (
      <div className="flex w-full min-w-0 items-start gap-2">
        <Check size={18} className="mt-0.5 text-success" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm" role="status">{message.text}</p>
          <Button variant="outline" className="mt-2" onClick={() => showInSchedule(destination)}>Показать в графике</Button>
        </div>
        <IconButton label="Скрыть уведомление" icon={X} variant="ghost" onClick={() => setMessage(undefined)} />
      </div>
    ) : null;

  function chooseDay(day: string) {
    clearDetails();
    setRequestedDay(day);
    if (board) {
      setWeekly(false);
      requestAnimationFrame(() => document.getElementById("schedule-day-" + day)?.focus({ preventScroll: true }));
    }
  }

  function weekLink(date: string) {
    return scheduleHref("week", date, scope) + (board ? "&layout=week" : "");
  }

  const filterCount = Number(Boolean(scope.platform)) + Number(Boolean(scope.format)) + Number(filter !== "all");
  const weekActions: ScheduleMenuAction[] = [
    { label: "Обзор месяца", icon: CalendarDays, href: scheduleHref("month", selectedDay, scope) },
    { label: "Текущая неделя", icon: CalendarRange, href: weekLink(today) },
  ];
  if (!failed) {
    if (weekEnd >= today) weekActions.push({
      label: "Заполнить из резерва", icon: Layers, opensDialog: true, disabled: busy || Boolean(moving),
      onSelect: () => setAutofill(true),
    });
    weekActions.push(
      { label: "История автозаполнения", icon: History, opensDialog: true, disabled: busy || Boolean(moving), onSelect: () => setHistoryOpen(true) },
      { label: "Отметить внеплановую публикацию", icon: Check, opensDialog: true, disabled: busy || Boolean(moving), onSelect: () => setRegistration({}) },
      { label: "Изменить шаблон с " + displayDate(editFrom, { day: "numeric", month: "long" }), icon: Pencil,
        disabled: busy || Boolean(moving) || !platforms.length, onSelect: () => setEditing(true) },
    );
  }
  const from = editing ? editFrom : start;
  const to = shiftDate(from, 6);
  const weekLabel = displayDate(from, from.slice(0, 7) === to.slice(0, 7) ? { day: "numeric" } : shortDate)
    + "–" + displayDate(to, { day: "numeric", month: "long", year: today.slice(0, 4) === to.slice(0, 4) ? undefined : "numeric" });

  return <DragDropProvider sensors={(defaults) => defaults.map((sensor) => sensor === KeyboardSensor ? scheduleKeyboard : sensor)}
    onDragStart={({ operation }) => {
      if (typeof operation.source?.id !== "string") return;
      groupTrigger.current = null;
      if (filter !== "all") {
        filterBeforeDrag.current = filter;
        setFilter("all");
        setDragFilterNote(true);
      }
      setPicker(undefined);
      setPickerTarget("");
      setPickerSelected(new Set());
      setAssigning(undefined);
      setAssignmentChoice("");
      setAssignmentSelected(new Set());
      setMoving(operation.source.id);
    }} onDragEnd={({ canceled, operation }) => {
      const previousFilter = filterBeforeDrag.current;
      filterBeforeDrag.current = undefined;
      setDragFilterNote(false);
      setMoving(undefined);
      if (previousFilter) setFilter(previousFilter);
      if (canceled || busy || editing || !operation.target) return;
      const sourceId = operation.source?.id;
      if (typeof sourceId !== "string") return;
      const groupEntry = groupsByDragId.get(sourceId);
      if (groupEntry) {
        if (operation.target.id === reserveTarget) {
          const ids = returnableReleaseIds(groupEntry.group);
          if (ids.length) void submitGroup(groupEntry.group.itemId, null, ids);
          else setMessage({ text: "В этой группе нет выпусков, которые можно вернуть в резерв.", error: true });
          return;
        }
        const target = targets.find(({ slot }) => slot.id === operation.target?.id);
        if (target) requestGroupMove(groupEntry.group.itemId, target, groupEntry.group.movable.map((release) => release.id));
        return;
      }
      const entry = latest.find(({ id }) => id === sourceId);
      if (!entry) return;
      if (operation.target.id === reserveTarget) {
        if (entry.status === "scheduled") move(entry, null);
        return;
      }
      const target = targets.find(({ slot }) => slot.id === operation.target?.id);
      if (target) move(entry, target);
    }}>
    <p className="sr-only" id="schedule-drag-instructions">Пробел — взять или перетащить сюда. Стрелки — переместить. Escape — отменить.</p>
    <div className="planner" data-dragging={Boolean(moving)} data-board={board} data-editing={editing}>
      <header className="planner-top">
        <div>
          <h1>{editing ? "График публикаций" : <><span className="md:hidden">График</span><span className="hidden md:inline">График публикаций</span></>}</h1>
          {!failed && !editing && <p className="planner-summary">
            Заполнено <b>{week.assignedSlots} из {week.totalSlots}</b> слотов
            {week.partialSlots > 0 && <> · Частично <b>{week.partialSlots}</b></>}
            {" · "}Нужно назначить <b>{counts.need}</b>
          </p>}
        </div>
        {!editing && <div className="planner-tools">
          {!failed && <Button ref={reserveTrigger} variant="outline" className="planner-reserve-link" aria-haspopup="dialog"
            disabled={Boolean(moving)} onClick={() => setReserveOpen(true)}>
            <Layers size={18} aria-hidden="true" />Резерв · {reserveGroups.length}
          </Button>}
          <Button variant={filterCount ? "default" : "outline"} aria-expanded={filtersOpen} aria-controls="planner-filters"
            aria-label={filterCount ? "Фильтры · " + filterCount : "Фильтры"} onClick={() => setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal size={17} aria-hidden="true" /><span className="hidden md:inline">Фильтры</span>{filterCount || null}
          </Button>
          <ScheduleActionMenu label="Ещё действия графика" actions={weekActions} />
        </div>}
      </header>
      {!editing && <div id="planner-filters" hidden={!filtersOpen} className="planner-filters">
        <ScheduleControls view="week" date={selectedDay} platforms={platforms} filters={scope} disabled={busy || Boolean(moving)}
          change={(next) => { setScope(next); applyFilter("all"); clearDetails(); setMessage(undefined); }} />
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Фильтр слотов">
          {(Object.keys(filterLabels) as ScheduleFilter[]).map((value) => {
            const selected = filter === value;
            return <button key={value} type="button" aria-pressed={selected} onClick={() => { clearDetails(); applyFilter(value); }}
              className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-control border px-2.5 text-xs font-medium transition-colors md:min-h-9",
                selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-muted")}>
              {filterLabels[value]}
              <span className={cn("tabular-nums", selected ? "text-background/70" : "text-muted-foreground")}>{counts[value]}</span>
            </button>;
          })}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Прошедшие незаполненные слоты видны во «Все».</p>
        <p className="mt-2 text-xs text-muted-foreground">
          Назначено выпусков · {scheduledReleaseCount} · {zone} · {currentTemplate.effectiveFrom
            ? "Версия шаблона с " + displayDate(currentTemplate.effectiveFrom, { day: "numeric", month: "long", year: "numeric" })
            : "Исходная версия шаблона"}
        </p>
      </div>}
      <div className="planner-period">
        <nav aria-label="Недели графика">
          {!editing && <Link className="week-control" href={weekLink(shiftDate(start, -7))} aria-label="Предыдущая неделя"><ChevronLeft size={16} /></Link>}
          <h2 id="schedule-week">{weekLabel}</h2>
          {!editing && <>
            <Link className="week-control" href={weekLink(shiftDate(start, 7))} aria-label="Следующая неделя"><ChevronRight size={16} /></Link>
            {start === weekStart(today)
              ? <Button size="sm" variant="outline" className="hidden md:inline-flex" onClick={() => chooseDay(today)}>Сегодня</Button>
              : <Link className="week-control planner-today" href={weekLink(today)}>Сегодня</Link>}
          </>}
          <small className="hidden text-muted-foreground md:inline">{zone}</small>
        </nav>
        {!editing && <div className="planner-modes" role="group" aria-label="Вид графика">
          <Button variant="ghost" size="sm" aria-pressed={!board} onClick={() => setWeekly(false)}><List size={16} />Список</Button>
          <Button variant="ghost" size="sm" aria-pressed={board} onClick={() => { clearDetails(); setWeekly(true); }}><CalendarDays size={16} />Неделя</Button>
        </div>}
      </div>
      <div className="planner-body">
      <section className="@container min-w-0" aria-labelledby="schedule-week">
        {focusSlot && !linkedTarget && !editing && !failed && <p role="status" className="mt-3 text-sm text-muted-foreground">
          Слот по ссылке недоступен на выбранную дату.
        </p>}
        {scoped && !editing && <p className="mt-2 text-xs text-muted-foreground">Итоги и резерв показаны по фильтрам. Пропуски, автозаполнение и история охватывают все площадки и форматы.</p>}
        {failed ? <p className="mt-4 text-sm text-destructive" role="alert">Не удалось загрузить график. Обновите страницу.</p> : <>
          {message && !message.destination && !editing && <p className={message.error ? "form-error mt-3" : "muted mt-3"} role={message.error ? "alert" : "status"}>{message.text}</p>}
          {!editing && missed.length > 0 && <details id="schedule-missed" className="mt-4 rounded-xl border bg-card p-4">
            <summary className="cursor-pointer font-medium">Пропущенные выпуски · {missed.length}</summary>
            <p className="muted my-2 text-sm">Дата прошла, публикация не подтверждена. Подбор работает для готовых выпусков из слотов. Закреплённые выпуски можно перенести вручную.</p>
            <Button variant="outline" disabled={busy || Boolean(moving)} onClick={() => setAutofill("missed")}>Подобрать свободные места</Button>
            <ul className="mt-3 max-h-[55vh] divide-y overflow-y-auto">
              {agendaGroups(missed).reverse().map((group) => <MissedScheduleGroup key={group[0].id}
                group={group} zone={zone} disabled={busy || Boolean(moving)}
                onPublish={setPublishing}
                onChoose={openPicker}
                onReturn={(itemId, ids) => submitGroup(itemId, null, ids)} />)}
            </ul>
          </details>}
          {editing ? <TemplateEditor initial={editingVersion.slots} startsOn={editFrom} platforms={platforms} busy={busy}
            error={message?.error ? message.text : undefined} cancel={() => {
            setEditing(false);
            setPicker(undefined);
            setPickerTarget("");
            setPickerSelected(new Set());
            setAssigning(undefined);
            setAssignmentChoice("");
            setAssignmentSelected(new Set());
            setMessage(undefined);
            clearDetails();
          }}
            save={(slots) => void perform(async () => {
              const result = await saveScheduleTemplate(userId, { slots, startsOn: editFrom, revision: editingVersion.revision });
              if ("error" in result) { setMessage({ text: result.error, error: true }); return; }
              if (editFrom === start) {
                setSavedTemplate({ slots: result.slots, revision: result.revision, effectiveFrom: editFrom });
              } else {
                router.push(`/schedule?week=${editFrom}`);
              }
              setEditing(false);
              setPicker(undefined);
              setPickerTarget("");
              setPickerSelected(new Set());
              setAssigning(undefined);
              setAssignmentChoice("");
              setAssignmentSelected(new Set());
              clearDetails();
              setMessage({ text: "Шаблон недели сохранён." });
            })} /> : <>
              {dragFilterNote && <p className="mt-2 text-xs text-muted-foreground" role="status">Для переноса показаны все слоты.</p>}
              {!visibleDays.length && <p role="status" className="my-4 text-sm text-muted-foreground">
                Нет публикаций по этим фильтрам. <Button size="sm" variant="outline"
                  onClick={() => { setScope(allReleases); applyFilter("all"); clearDetails(); }}>Сбросить фильтры</Button>
              </p>}
              {!board && <nav aria-label="Дни недели" className="planner-dates">
                {days.map((day, index) => <button type="button" key={day} onClick={() => chooseDay(day)}
                  disabled={!matches.includes(day)} aria-pressed={selectedDay === day && matches.includes(day)}
                  aria-label={displayDate(day, { weekday: "long", day: "numeric", month: "long" })}
                  aria-current={day === today ? "date" : undefined}>
                  <span>{["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"][index]}</span><b>{Number(day.slice(-2))}</b>
                </button>)}
              </nav>}
              <ol className="planner-days">
                {displayedDays.map(({ day, index, past, completion, dayTargets, visibleTargets, visibleOutside }) => {
                  const publishedOutside = groupByMaterial(visibleOutside.filter((entry) => entry.status === "published"));
                  const outsideCards = [
                    ...publishedOutside.map((group) => <ScheduleGroupCard key={group.itemId} group={group} variant="outside" />),
                    ...visibleOutside.filter((entry) => entry.status === "scheduled").map(outsideCard),
                  ];
                  return <ScheduleDay key={day} date={day} weekday={weekdays[index]} isToday={day === today} isPast={past}
                    completion={completion} board={board} index={index} onChoose={() => chooseDay(day)}
                    isEmpty={dayTargets.length === 0 && visibleOutside.length === 0}
                    emptyDescription={index === 6 ? "Резерв, аналитика и подготовка следующей недели" : undefined}
                    outside={outsideCards.length ? outsideCards : undefined}>
                    {visibleTargets.map((target) => {
                      const { slot } = target;
                      const slotState = slotCompletion(slot, day, latest);
                      const compatible = Boolean(moving && groupsByDragId.get(String(moving))?.group.movable.some((release) => canFill(target, release)))
                        || Boolean(moving && latest.some((entry) => entry.id === moving && canFill(target, entry)));
                      const slotPlatforms = slotTargets(slot).map(({ platformKey, method }) => ({
                        key: platformKey, label: publicationLabel(platformKey, method, platformName(platformKey)),
                      }));
                      const isSelected = selectedSlot?.slotId === slot.id && selectedSlot.date === day;
                      const groups = slotGroups.get(targetKey(day, slot.id)) ?? [];
                      return <Fragment key={slot.id}>
                        <DropZone dropId={slot.id} disabled={past || busy}
                          accepts={(id) => {
                            const key = String(id);
                            const group = groupsByDragId.get(key)?.group;
                            if (group) return group.movable.some((release) => canFill({ slot, date: day }, release));
                            const entry = latest.find((item) => item.id === key);
                            return Boolean(entry && canFill({ slot, date: day }, entry));
                          }}>
                          {({ ref, isDropTarget }) => <ScheduleSlotCard
                            board={board}
                            slot={slot}
                            category={scheduleSlotCategory(slot)}
                            formatLabel={formats[slot.format]}
                            platforms={slotPlatforms}
                            completion={slotState}
                            publications={groups.length ? <ul className="space-y-1.5">{groups.map((group) => slotGroupCard(group, target))}</ul> : undefined}
                            dropState={moving ? (compatible ? "available" : "blocked") : undefined}
                            isDropTarget={isDropTarget}
                            disabled={past || busy || Boolean(moving)}
                            past={past}
                            selected={isSelected}
                            onSelect={(trigger) => selectSlot(slot.id, day, trigger)}
                            dropRef={ref}
                            onAssign={(trigger) => openAssignment(slot.id, day, trigger)}
                            onCreate={past || !slotState.freePlatforms.length ? undefined : () => openQuickMaterial(target)}
                            onRegister={busy || moving || !slotState.freePlatforms.length ? undefined : () => setRegistration({
                              target: { ...target, revision: currentTemplate.revision, freePlatforms: slotState.freePlatforms },
                            })}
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
      {!editing && <div className="planner-side min-w-0 self-stretch space-y-5">
        {!reserveOpen && <DropZone dropId={reserveTarget} disabled={busy || editing || failed}
          accepts={(id) => {
            const key = String(id);
            const group = groupsByDragId.get(key)?.group;
            if (group) return group.scheduled.length > 0;
            return latest.some((entry) => entry.id === key && entry.status === "scheduled");
          }}>
          {({ ref, isDropTarget }) => board ? <div ref={ref} className="planner-return" data-over={isDropTarget}>Вернуть в резерв</div> : <ScheduleReserve
            dropRef={ref}
            isDropTarget={isDropTarget}
            detailsOpen={Boolean(details)}
            summary={!failed && reserveGroups.length ? reserveCount : undefined}
            failed={failed}
            query={reserveQuery} total={reserveGroups.length} found={matchingReserveGroups.length} onQueryChange={setReserveQuery}
            footer={!failed && weekEnd >= today && <Button className="mt-4 w-full" variant="outline" disabled={busy || Boolean(moving)}
              onClick={() => setAutofill(true)}><CalendarRange size={17} />Заполнить неделю</Button>}
            headingRef={reserveHeading}>
            {matchingReserveGroups.map((group) => reserveGroupCard(group))}
          </ScheduleReserve>}
        </DropZone>}
        {details && <div ref={desktopDetailsRef} className="hidden xl:block">{details}</div>}
      </div>}
      </div>
    </div>
    {!reserveOpen && !editing && assignmentFeedback &&
      <div className="planner-feedback fixed inset-x-3 bottom-3 z-40 rounded-panel border border-border bg-card p-3 shadow-lg sm:inset-x-auto sm:right-5 sm:bottom-5 sm:max-w-md">
        {assignmentFeedback}
      </div>}
    {reserveOpen && !editing && <SchedulePlanningDialog id="schedule-reserve-panel" title="Резерв"
      description={reserveGroups.length ? reserveCount : undefined} drawer busy={busy} onClose={closeReserve}
      footer={!picker && !confirming ? assignmentFeedback : undefined}>
      {message && !message.destination && !picker && !confirming && <p className={message.error ? "form-error mb-2" : "muted mb-2"}
        role={message.error ? "alert" : "status"}>{message.text}</p>}
      <ScheduleReserve panel failed={failed} summary={reserveGroups.length ? reserveCount : undefined} headingRef={reserveHeading}
        query={reserveQuery} total={reserveGroups.length} found={matchingReserveGroups.length} onQueryChange={setReserveQuery}>
        {matchingReserveGroups.map((group) => reserveGroupCard(group, true))}
      </ScheduleReserve>
    </SchedulePlanningDialog>}
    {(picker || assigningTarget) && <SchedulePlanningDialog id="schedule-planning"
      title={picker ? (picker.isMove ? "Перенести в другой слот" : "Выбрать слот") : "Назначить из резерва"}
      description={picker ? pickerTitle : assigningTarget
        ? `${assigningTarget.slot.title} · ${displayDate(assigningTarget.date, shortDate)} · ${assigningTarget.slot.time} ${zone}`
        : undefined}
      busy={busy} onClose={dismissPlanning}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={dismissPlanning}>Отмена</Button>
        <Button disabled={busy || !canPlan}
          onClick={confirmPlanning}>
          {busy ? "Сохраняем…" : planningCount ? planningAction + " " + releaseCountLabel(planningCount) : planningAction}
        </Button>
      </>}>
      {picker ? <ScheduleSlotPicker targets={pickerOptions} value={pickerTarget} onChange={choosePickerTarget}
        selected={pickerSelected} onToggle={togglePickerRelease} busy={busy} platformName={platformName} />
        : assigningTarget && <ScheduleReservePicker options={assignmentOptions} value={assignmentChoice}
          onChange={pickAssignmentMaterial} selected={assignmentSelected} onToggle={toggleAssignmentRelease}
          busy={busy} platformName={platformName}
          onAddReadyVideo={assigningTarget.slot.format === "video" ? () => {
            const { slot, date } = assigningTarget;
            const free = slotCompletion(slot, date, latest).freePlatforms;
            const targets = slotTargets(slot).filter(({ platformKey }) => free.includes(platformKey));
            setReadyVideo({ ...assigningTarget, revision: currentTemplate.revision,
              platforms: targets.map(({ platformKey, method }) => ({
                key: platformKey, label: publicationLabel(platformKey, method, platformName(platformKey)),
              })),
            });
          } : undefined} />}
      {message?.error && <p className="form-error mt-3" role="alert">{message.text}</p>}
    </SchedulePlanningDialog>}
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
    <dialog ref={confirmDialog} className="idea-dialog" aria-labelledby="group-confirm-title" aria-describedby="group-confirm-description"
      onCancel={(event) => { if (pending.current) event.preventDefault(); }}
      onClose={() => {
        setConfirming(undefined);
        setConfirmSelected(new Set());
        setConfirmError("");
        groupTrigger.current?.focus();
      }}>
      <div className="dialog-heading">
        <h2 id="group-confirm-title" ref={confirmHeading} tabIndex={-1}>Назначить группу?</h2>
      </div>
      {confirming && confirmGroup && confirmPlan ? <>
        <p id="group-confirm-description" className="mt-2 text-sm text-muted-foreground">
          «{confirmGroup.title}» · {weekdays[confirming.target.slot.day]} · {displayDate(confirming.target.date, { day: "numeric", month: "long" })} · {confirming.target.slot.time} · {confirming.target.slot.title}
        </p>
        {confirmPlan.assignable.length > 0 && <section className="mt-3">
          <h3 className="text-sm font-medium text-foreground">Доступные выпуски</h3>
          <ul className="mt-1 space-y-1">
            {confirmPlan.assignable.map((release) => {
              const checked = confirmSelected.has(release.id);
              const duplicate = !checked && confirmSelectedPlatforms.has(release.platform_key);
              return <li key={release.id}>
                <label className={cn("flex items-start gap-2 text-sm", duplicate ? "text-muted-foreground" : "text-foreground")}>
                  <input type="checkbox" checked={checked} disabled={busy || duplicate}
                    onChange={() => toggleConfirmRelease(release.id)} className="mt-1 size-4 shrink-0 accent-[var(--terra)]" />
                  <span className="min-w-0 break-words">
                    {releaseLabel(release)}
                    {duplicate && <span className="block text-xs text-muted-foreground">Площадка уже выбрана другим выпуском</span>}
                  </span>
                </label>
              </li>;
            })}
          </ul>
        </section>}
        {confirmPlan.already.length > 0 && <section className="mt-3">
          <h3 className="text-sm font-medium text-foreground">Уже в этом слоте</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {confirmPlan.already.map((release) => <li key={release.id}>{releaseLabel(release)} — уже назначен</li>)}
          </ul>
        </section>}
        {confirmGroup.published.length > 0 && <section className="mt-3">
          <h3 className="text-sm font-medium text-foreground">Опубликованы и останутся на месте</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {confirmGroup.published.map((release) => <li key={release.id}>{releaseLabel(release)} — опубликован, не переносится</li>)}
          </ul>
        </section>}
        {confirmPlan.plan.incompatible.length > 0 && <section className="mt-3">
          <h3 className="text-sm font-medium text-foreground">Несовместимые выпуски</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {confirmPlan.plan.incompatible.map(({ release, reason }) => <li key={release.id}>
              {releaseLabel(release)} — {groupPlanReasonLabel(reason)}
            </li>)}
          </ul>
        </section>}
        {confirmPlan.plan.occupied.length > 0 && <section className="mt-3">
          <h3 className="text-sm font-medium text-foreground">Занятые площадки</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {confirmPlan.plan.occupied.map((occupant) => <li key={occupant.platformKey}>
              {platformName(occupant.platformKey)} — {occupant.status === "published" ? "опубликован" : "назначен"} другой выпуск
            </li>)}
          </ul>
        </section>}
        {confirmPlan.uncoveredFreePlatforms.length > 0 && <section className="mt-3">
          <h3 className="text-sm font-medium text-foreground">Нет выпуска для площадки</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {confirmPlan.uncoveredFreePlatforms.map((key) => <li key={key}>{platformName(key)} — выпуск не выбран</li>)}
          </ul>
        </section>}
        {confirmPlan.plan.missingIds.length > 0 && <p className="form-error mt-3" role="alert">
          Отсутствующие выпуски: {confirmPlan.plan.missingIds.length}.
        </p>}
        {confirmPlan.plan.duplicatePlatforms.length > 0 && <p className="mt-3 text-xs text-warning">
          На одной площадке выбрано несколько выпусков. Оставьте по одному выпуску на площадку.
        </p>}
      </> : null}
      {confirmError && <p className="form-error" role="alert">{confirmError}</p>}
      <div className="form-actions">
        <Button variant="ghost" disabled={busy} onClick={closeConfirm}>Отмена</Button>
        <Button variant="default" disabled={busy || !confirmCanSubmit} onClick={confirmSelectedGroup}>
          {busy ? "Назначаем…" : `Назначить${confirmCompatibleSelected.length ? ` · ${releaseCountLabel(confirmCompatibleSelected.length)}` : ""}`}
        </Button>
      </div>
    </dialog>
    {historyOpen && <ScheduleHistoryDialog key={start} userId={userId} week={start} platformName={platformName}
      onClose={() => setHistoryOpen(false)} onUndone={(saved) => {
        setHistoryOpen(false);
        setUpdates((previous) => ({ ...previous, ...Object.fromEntries(saved.map((release) => [release.id, release])) }));
        applyFilter("all");
        setMessage({ text: "Пересчёт отменён. Восстановлен прежний график." });
        router.refresh();
      }} />}
    {autofill && <ScheduleAutofillDialog missed={autofill === "missed"} userId={userId} week={start} onClose={() => setAutofill(false)} onApplied={(saved, moved) => {
      setAutofill(false);
      setScope(allReleases);
      setUpdates((previous) => ({ ...previous, ...Object.fromEntries(saved.map((release) => [release.id, release])) }));
      applyFilter("all");
      const firstTarget = targets.find(({ date, slot }) =>
        saved.some((release) => release.scheduled_on === date && release.schedule_slot === slot.id));
      reportPlacement(autofill === "missed" ? "Перенесено " + releaseCountLabel(moved) : moved ? `Переносов · ${moved} · Из резерва · ${saved.length - moved}` : "Из резерва назначено " + releaseCountLabel(saved.length),
        saved.map(({ platform_key, publication_method }) => publicationLabel(platform_key, publication_method, platformName(platform_key))),
        firstTarget);
      router.refresh();
    }} />}
    {quickMaterial && <ScheduleQuickMaterialDialog userId={userId} target={quickMaterial}
      onClose={() => setQuickMaterial(undefined)} onSaved={(title, keys) => {
        setQuickMaterial(undefined);
        applyFilter("all");
        reportPlacement(`«${title}» назначен на ${placementTime(quickMaterial)}`,
          quickMaterial.platforms.filter(({ key }) => keys.includes(key)).map(({ label }) => label), quickMaterial);
        router.refresh();
      }} />}
    {readyVideo && <ScheduleReadyVideoDialog userId={userId} target={readyVideo}
      onClose={() => setReadyVideo(undefined)} onSaved={(platformKeys) => {
        setReadyVideo(undefined);
        applyFilter("all");
        reportPlacement("Ролик назначен на " + placementTime(readyVideo),
          readyVideo.platforms.filter(({ key }) => platformKeys.includes(key)).map(({ label }) => label), readyVideo);
        router.refresh();
      }} />}
    {publishing && <MarkPublishedDialog userId={userId} entries={publishing} today={today}
      onClose={() => setPublishing(undefined)} onSaved={(saved) => {
        setUpdates((current) => ({ ...current, ...Object.fromEntries(saved.map((row) => [row.id, row])) }));
        setMessage({ text: `В архиве сохранено · ${releaseCountLabel(saved.length)}` });
        router.refresh();
      }} />}
    {registration && <SchedulePublicationDialog userId={userId} today={today} platforms={platforms}
      target={registration.target} onClose={() => setRegistration(undefined)} onSaved={(calendarDay) => {
        setRegistration(undefined);
        applyFilter("all");
        setMessage({ text: "Публикация зарегистрирована." });
        const calendarWeek = weekStart(calendarDay);
        if (calendarWeek !== start) router.push(`/schedule?week=${calendarWeek}`);
        else router.refresh();
      }} />}
    <DragOverlay>
      {(source) => {
        const key = String(source.id);
        const group = groupsByDragId.get(key)?.group;
        if (group) return <ScheduleGroupCard group={group} variant="overlay"
          dragRef={() => undefined} handleRef={() => undefined} />;
        const entry = latest.find((item) => item.id === key);
        return entry ? <SchedulePublicationCard entry={entry} variant="overlay"
          dragRef={() => undefined} handleRef={() => undefined} /> : null;
      }}
    </DragOverlay>
  </DragDropProvider>;
}
