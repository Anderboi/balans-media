"use client";

import { Zone } from "./zone";
import { ChevronRight, MousePointerClick, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContentTypeBadge } from "@/components/ui/content-type-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { PlatformLabel } from "@/components/ui/platform-label";
import { SectionHeader } from "@/components/ui/section-header";
import { Surface } from "@/components/ui/surface";
import { displayDate } from "@/lib/publications";
import { isPublicationMethodCompatible, publicationLabel, publicationMethodsForPlatform, type PublicationMethod } from "@/lib/publication-methods";
import { releaseCountLabel } from "@/lib/schedule-grouping";
import { editorialSchedule } from "@/lib/schedule-editorial-template";
import { defaultSchedule, maxScheduleBriefLength, slotTargets, weekdays, type ScheduleSlot } from "@/lib/schedule-template";
import {
  newTemplateSlot, orderedSlots, removeSlotFromDraft, slotsForDay, templateCountLabel,
  templatesEqual, validateTemplateDraft, type TemplateField, type TemplateFieldErrors,
} from "@/lib/schedule-template-draft";
import { formats, type Platform } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { ScheduleCategoryIcon } from "./schedule-category-icon";
import { scheduleCategoryBadge, scheduleSlotCategory } from "./schedule-content-category";

type TemplateEditorProps = {
  initial: ScheduleSlot[];
  startsOn: string;
  platforms: Platform[];
  busy: boolean;
  error?: string;
  save: (draft: ScheduleSlot[]) => void;
  cancel: () => void;
};

const draftDialogs = {
  editorial: {
    title: "Загрузить сетку на 14 слотов?",
    description: "Черновик заполнится 14 рубриками на 21 выпуск с расписанием и заданиями. Проверьте сетку и сохраните шаблон, чтобы применить его с указанной недели.",
    confirm: "Загрузить в черновик",
  },
  restore: {
    title: "Восстановить типовой шаблон?",
    description: "Черновик заменится типовой сеткой. Чтобы применить её с указанной недели, сохраните шаблон.",
    confirm: "Восстановить",
  },
  cancel: {
    title: "Отменить изменения?",
    description: "Несохранённые изменения шаблона будут потеряны.",
    confirm: "Отменить изменения",
  },
};

type DraftDialog = keyof typeof draftDialogs;

const controlClass = "mt-1.5 min-h-11 w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-foreground outline-none transition-colors aria-[invalid=true]:border-destructive";
const fieldErrorClass = "mt-1 text-xs font-medium text-destructive";

function cloneSlots(slots: ScheduleSlot[]): ScheduleSlot[] {
  return slots.map((slot) => ({
    ...slot,
    platforms: [...slot.platforms],
    targets: slot.targets ? slot.targets.map((target) => ({ ...target })) : undefined,
  }));
}

function dataFieldId(prefix: string, field: TemplateField) {
  return `${prefix}-${field}`;
}

function SlotSettings({ slot, platforms, instance, errors, onUpdate, onRemove, onClose }: {
  slot: ScheduleSlot;
  platforms: Platform[];
  instance: "inline" | "pane";
  errors: TemplateFieldErrors;
  onUpdate: (changes: Partial<ScheduleSlot>) => void;
  onRemove: () => void;
  onClose?: () => void;
}) {
  const prefix = `template-${instance}-${slot.id}`;
  const errorId = (field: TemplateField) => `${prefix}-${field}-error`;
  const describedBy = (field: TemplateField, hint?: string) => {
    const ids = [errors[field] ? errorId(field) : null, hint].filter(Boolean);
    return ids.length ? ids.join(" ") : undefined;
  };
  function targetMethod(key: string) {
    return slot.targets?.find((target) => target.platformKey === key)?.method ?? null;
  }
  function defaultMethod(key: string): PublicationMethod | null {
    const compatible = publicationMethodsForPlatform(key)
      .filter((definition) => isPublicationMethodCompatible(key, definition.method, slot.format));
    return compatible.length === 1 ? compatible[0].method : null;
  }
  function withTargets(platformKeys: string[], methods?: Map<string, PublicationMethod | null>): Partial<ScheduleSlot> {
    const targets = platformKeys.map((key) => ({
      platformKey: key,
      method: methods?.has(key) ? methods.get(key) ?? null : targetMethod(key),
    }));
    return { platforms: platformKeys, targets: targets.length ? targets : undefined };
  }
  function togglePlatform(key: string, checked: boolean) {
    const next = checked ? [...slot.platforms, key] : slot.platforms.filter((item) => item !== key);
    onUpdate(withTargets(next, checked ? new Map([[key, defaultMethod(key)]]) : undefined));
  }
  function changeMethod(key: string, value: string) {
    const method = value ? value as PublicationMethod : null;
    onUpdate(withTargets(slot.platforms, new Map([[key, method]])));
  }
  return <Surface variant="card" className="p-3 md:p-4">
    <SectionHeader as={instance === "pane" ? "h3" : "h4"} title="Настройки слота"
      description={slot.title.trim() ? `«${slot.title.trim()}»` : "Без названия"}
      actions={onClose ? <IconButton label="Свернуть настройки слота" icon={X} variant="ghost"
        onClick={onClose} /> : undefined} />
    <div className="mt-3 space-y-3.5">
      <div>
        <label htmlFor={dataFieldId(prefix, "title")} className="text-sm font-medium text-foreground">Название рубрики</label>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Постоянное название вида публикации, а не конкретного материала текущей недели.
        </p>
        <input id={dataFieldId(prefix, "title")} value={slot.title} maxLength={100} required
          aria-invalid={Boolean(errors.title)} aria-describedby={describedBy("title")}
          onChange={(event) => onUpdate({ title: event.target.value })} className={controlClass} />
        {errors.title && <p id={errorId("title")} className={fieldErrorClass}>{errors.title}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={dataFieldId(prefix, "day")} className="text-sm font-medium text-foreground">День недели</label>
          <select id={dataFieldId(prefix, "day")} value={slot.day} required
            aria-invalid={Boolean(errors.day)} aria-describedby={describedBy("day")}
            onChange={(event) => onUpdate({ day: Number(event.target.value) })} className={controlClass}>
            {weekdays.map((name, day) => <option key={name} value={day}>{name}</option>)}
          </select>
          {errors.day && <p id={errorId("day")} className={fieldErrorClass}>{errors.day}</p>}
        </div>
        <div>
          <label htmlFor={dataFieldId(prefix, "time")} className="text-sm font-medium text-foreground">Время (<Zone />)</label>
          <input id={dataFieldId(prefix, "time")} type="time" value={slot.time} required
            aria-invalid={Boolean(errors.time)} aria-describedby={describedBy("time")}
            onChange={(event) => onUpdate({ time: event.target.value })}
            className={cn(controlClass, "font-mono tabular-nums")} />
          {errors.time && <p id={errorId("time")} className={fieldErrorClass}>{errors.time}</p>}
        </div>
      </div>
      <div>
        <label htmlFor={dataFieldId(prefix, "format")} className="text-sm font-medium text-foreground">Формат</label>
        <select id={dataFieldId(prefix, "format")} value={slot.format} required
          aria-invalid={Boolean(errors.format)} aria-describedby={describedBy("format")}
          onChange={(event) => onUpdate({ format: event.target.value as ScheduleSlot["format"] })} className={controlClass}>
          {Object.entries(formats).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {errors.format && <p id={errorId("format")} className={fieldErrorClass}>{errors.format}</p>}
      </div>
      <fieldset aria-describedby={[errors.platforms ? errorId("platforms") : null, errors.targets ? errorId("targets") : null]
        .filter(Boolean).join(" ") || undefined}>
        <legend className="text-sm font-medium text-foreground">Площадки и способы публикации</legend>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Для каждой площадки выберите способ. «Способ не указан» сохраняет прежнюю совместимость по формату материала.
        </p>
        <ul className="mt-2 space-y-1.5">
          {platforms.map(({ key, label }) => {
            const checked = slot.platforms.includes(key);
            const method = targetMethod(key);
            const compatible = method === null || isPublicationMethodCompatible(key, method, slot.format);
            return <li key={key} className={cn(
              "rounded-control border p-2.5 transition-colors",
              checked ? "border-accent-foreground bg-accent/25" : "border-border bg-card",
            )}>
              <label className="flex min-h-9 cursor-pointer items-center gap-2">
                <input id={`${prefix}-platform-${key}`} type="checkbox" checked={checked} className="size-4 accent-accent-foreground"
                  onChange={(event) => togglePlatform(key, event.target.checked)} />
                <PlatformLabel label={label} platformKey={key}
                  className={cn("text-sm", checked ? "text-foreground" : "text-muted-foreground")} />
              </label>
              {checked && <div className="mt-1.5 sm:ps-6">
                <label htmlFor={`${prefix}-method-${key}`} className="text-xs text-muted-foreground">Способ публикации</label>
                <select id={`${prefix}-method-${key}`} value={method ?? ""}
                  onChange={(event) => changeMethod(key, event.target.value)}
                  className={cn(controlClass, "mt-1 min-h-9 py-1 text-xs")}>
                  <option value="">Способ не указан</option>
                  {publicationMethodsForPlatform(key).map((definition) => (
                    <option key={definition.method} value={definition.method}
                      disabled={!isPublicationMethodCompatible(key, definition.method, slot.format)}>
                      {definition.label}
                    </option>
                  ))}
                </select>
                {!compatible && <p className="mt-1 text-xs font-medium text-destructive">
                  Несовместимо с форматом «{formats[slot.format]}».
                </p>}
              </div>}
            </li>;
          })}
        </ul>
        {errors.platforms && <p id={errorId("platforms")} className={fieldErrorClass}>{errors.platforms}</p>}
        {errors.targets && <p id={errorId("targets")} className={fieldErrorClass}>{errors.targets}</p>}
      </fieldset>
      <div>
        <label htmlFor={dataFieldId(prefix, "description")} className="text-sm font-medium text-foreground">Краткое описание</label>
        <p id={`${prefix}-description-hint`} className="mt-0.5 text-xs text-muted-foreground">
          Короткая подпись для карточки в графике.
        </p>
        <textarea id={dataFieldId(prefix, "description")} value={slot.description} maxLength={220} rows={2}
          aria-invalid={Boolean(errors.description)} aria-describedby={describedBy("description", `${prefix}-description-hint`)}
          onChange={(event) => onUpdate({ description: event.target.value })}
          className={cn(controlClass, "resize-y leading-relaxed")} />
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          {errors.description
            ? <p id={errorId("description")} className={cn(fieldErrorClass, "mt-0")}>{errors.description}</p>
            : <span />}
          <span className={cn("font-mono text-xs tabular-nums", slot.description.length >= 200 ? "text-warning" : "text-muted-foreground")}>
            {slot.description.length} / 220
          </span>
        </div>
      </div>
      <div>
        <label htmlFor={dataFieldId(prefix, "brief")} className="text-sm font-medium text-foreground">Подробное описание</label>
        <p id={`${prefix}-brief-hint`} className="mt-0.5 text-xs text-muted-foreground">
          Опишите задачу для автора. Можно добавить структуру, объём, исходники и требования к публикации.
        </p>
        <textarea id={dataFieldId(prefix, "brief")} value={slot.brief ?? ""} maxLength={maxScheduleBriefLength} rows={7}
          aria-invalid={Boolean(errors.brief)} aria-describedby={describedBy("brief", `${prefix}-brief-hint`)}
          onChange={(event) => onUpdate({ brief: event.target.value })}
          className={cn(controlClass, "min-h-36 resize-y leading-relaxed")} />
        {errors.brief && <p id={errorId("brief")} className={fieldErrorClass}>{errors.brief}</p>}
        <p className="text-end font-mono text-xs tabular-nums text-muted-foreground">
          {slot.brief?.length ?? 0} / {maxScheduleBriefLength}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <Button variant="ghost" className="min-h-9 px-2 text-xs text-destructive hover:bg-destructive/10" onClick={onRemove}>
          <Trash2 size={15} aria-hidden="true" />Удалить слот
        </Button>
        {onClose && <Button variant="ghost" className="min-h-9 px-2 text-xs" onClick={onClose}>Свернуть</Button>}
      </div>
    </div>
  </Surface>;
}

export function TemplateEditor({ initial, startsOn, platforms, busy, error, save, cancel }: TemplateEditorProps) {
  const [baseline] = useState<ScheduleSlot[]>(() => cloneSlots(initial));
  const [draft, setDraft] = useState<ScheduleSlot[]>(() => cloneSlots(initial));
  const [selectedId, setSelectedId] = useState<string | undefined>(() => orderedSlots(initial)[0]?.id);
  const [errors, setErrors] = useState<Record<string, TemplateFieldErrors>>({});
  const [errorSlotIds, setErrorSlotIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string>();
  const [dialog, setDialog] = useState<DraftDialog>();
  const dialogCopy = dialog ? draftDialogs[dialog] : undefined;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);
  const dirty = useMemo(() => !templatesEqual(draft, baseline), [draft, baseline]);
  const selected = draft.find((slot) => slot.id === selectedId);
  const visibleErrorSlotIds = errorSlotIds.filter((id) => errors[id]);
  const platformLabels = new Map(platforms.map(({ key, label }) => [key, label]));

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (dialog && !element.open) element.showModal();
    if (!dialog && element.open) element.close();
  }, [dialog]);

  function updateSlot(id: string, changes: Partial<ScheduleSlot>) {
    setDraft((current) => current.map((slot) => slot.id === id ? { ...slot, ...changes } : slot));
    setErrors((current) => {
      const slotErrors = current[id];
      if (!slotErrors) return current;
      const next = { ...slotErrors };
      for (const key of Object.keys(changes)) delete next[key as TemplateField];
      if (Object.keys(next).length) return { ...current, [id]: next };
      const rest = { ...current };
      delete rest[id];
      return rest;
    });
  }

  function addSlot(day: number) {
    if (draft.length >= 40) return;
    const slot = newTemplateSlot(day, crypto.randomUUID());
    setDraft((current) => [...current, slot]);
    setSelectedId(slot.id);
    requestAnimationFrame(() => document.getElementById(`template-slot-${slot.id}`)?.scrollIntoView({ block: "nearest" }));
  }

  function removeSlot(id: string) {
    const result = removeSlotFromDraft(draft, id);
    setDraft(result.slots);
    setSelectedId((current) => current === id ? result.nextId : current);
    setErrors((current) => {
      if (!current[id]) return current;
      const rest = { ...current };
      delete rest[id];
      return rest;
    });
    setErrorSlotIds((current) => current.filter((candidate) => candidate !== id));
  }

  function focusSlot(id: string) {
    setSelectedId(id);
    requestAnimationFrame(() => document.getElementById(`template-slot-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  function submit() {
    const cleaned = draft.map((slot) => ({
      ...slot, title: slot.title.trim(), description: slot.description.trim(), brief: slot.brief?.trim() || undefined,
    }));
    const validation = validateTemplateDraft(cleaned);
    if (!validation.valid) {
      setDraft(cleaned);
      setErrors(validation.fieldErrors);
      setErrorSlotIds(validation.errorSlotIds);
      setFormError(validation.formError);
      const first = validation.errorSlotIds[0];
      if (first) setSelectedId(first);
      requestAnimationFrame(() => {
        if (first) document.getElementById(`template-slot-${first}`)?.scrollIntoView({ block: "nearest" });
        errorSummary.current?.focus({ preventScroll: true });
      });
      return;
    }
    setErrors({});
    setErrorSlotIds([]);
    setFormError(undefined);
    save(cleaned);
  }

  function loadPreset(preset: ScheduleSlot[]) {
    const next = cloneSlots(preset);
    setDraft(next);
    setSelectedId(orderedSlots(next)[0]?.id);
    setErrors({});
    setErrorSlotIds([]);
    setFormError(undefined);
    setDialog(undefined);
  }

  function requestCancel() {
    if (dirty) setDialog("cancel");
    else cancel();
  }

  return <form noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
    <Surface variant="panel" aria-busy={busy}>
      <header className="sticky top-0 z-20 rounded-t-panel border-b border-border bg-card px-3 py-3 md:px-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words font-serif text-xl font-normal leading-tight text-foreground">Шаблон недели</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Действует с {displayDate(startsOn, { day: "numeric", month: "long", year: "numeric" })} до следующей версии.</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-mono text-foreground">{templateCountLabel(draft.length)} · {releaseCountLabel(draft.reduce((total, slot) => total + slot.platforms.length, 0))}</span>
              {dirty && <span className="inline-flex items-center gap-1 text-warning">
                <span aria-hidden="true">•</span>Изменения не сохранены
              </span>}
            </p>
          </div>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setDialog("editorial")}>
              Загрузить сетку 14 / 21
            </Button>
            <IconButton label="Восстановить типовой шаблон" icon={RotateCcw} variant="ghost"
              className="md:hidden" disabled={busy} onClick={() => setDialog("restore")} />
            <Button variant="ghost" className="hidden md:inline-flex" disabled={busy}
              onClick={() => setDialog("restore")}>Восстановить типовой</Button>
            <Button variant="ghost" disabled={busy} onClick={requestCancel}>Отмена</Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Сохраняем…" : <>
                <span className="md:hidden">Сохранить</span>
                <span className="hidden md:inline">Сохранить шаблон</span>
              </>}
            </Button>
          </div>
        </div>
        {error && <p role="alert" className="mt-2 rounded-control border border-destructive/40 bg-destructive/5 px-2.5 py-2 text-sm text-destructive">
          {error}
        </p>}
        {(visibleErrorSlotIds.length > 0 || formError) && <div ref={errorSummary} tabIndex={-1} role="alert"
          className="mt-2 rounded-card border border-destructive/40 bg-destructive/5 p-3">
          <p className="text-sm font-medium text-foreground">Исправьте ошибки в шаблоне</p>
          {formError && visibleErrorSlotIds.length === 0 && <p className="mt-1 text-xs text-muted-foreground">{formError}</p>}
          {visibleErrorSlotIds.length > 0 && <ul className="mt-1.5 space-y-1">
            {visibleErrorSlotIds.map((id) => {
              const slot = draft.find((candidate) => candidate.id === id);
              if (!slot) return null;
              return <li key={id} className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
                <button type="button" onClick={() => focusSlot(id)}
                  className="font-medium text-destructive underline underline-offset-2 hover:no-underline">
                  {weekdays[slot.day]} · {slot.title.trim() || "Без названия"}
                </button>
                <span className="text-muted-foreground">{Object.values(errors[id] ?? {})[0]}</span>
              </li>;
            })}
          </ul>}
        </div>}
      </header>
      <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
        <div className="grid xl:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0">
            <ol className="divide-y divide-border/60">
              {weekdays.map((weekday, day) => {
                const daySlots = slotsForDay(draft, day);
                return <li key={weekday}>
                  <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-3 py-1.5 md:px-4">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                      <h3 className="text-sm font-medium text-foreground">{weekday}</h3>
                      <span className="font-mono text-xs text-muted-foreground">{templateCountLabel(daySlots.length)}</span>
                    </div>
                    <IconButton label={`Добавить слот: ${weekday}`} icon={Plus} variant="ghost"
                      disabled={draft.length >= 40} onClick={() => addSlot(day)} />
                  </div>
                  {daySlots.length ? <ul className="divide-y divide-border/40">
                    {daySlots.map((slot) => {
                      const isSelected = slot.id === selectedId;
                      const category = scheduleSlotCategory(slot);
                      const badge = scheduleCategoryBadge(slot.title, slot.format, category, formats[slot.format]);
                      const slotErrors = errors[slot.id];
                      return <li key={slot.id} id={`template-slot-${slot.id}`}
                        className={cn("border-s-2 transition-colors", isSelected ? "border-s-accent-foreground bg-accent/5" : "border-s-transparent")}>
                        <div className="px-3 py-2.5 md:px-4">
                          <div className="flex items-start gap-2.5">
                            <time dateTime={slot.time} className="mt-1 w-11 shrink-0 font-mono text-xs font-medium text-foreground">
                              {slot.time}
                              <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground"><Zone /></span>
                            </time>
                            <ScheduleCategoryIcon category={category} className="size-8 rounded-control" />
                            <h4 className="min-w-0 flex-1">
                              <button type="button" aria-pressed={isSelected} onClick={() => setSelectedId(slot.id)}
                                className="group w-full min-w-0 rounded-control py-0.5 text-left">
                                <span className={cn("block break-words text-sm font-medium transition-colors",
                                  isSelected ? "text-accent-foreground" : "text-foreground group-hover:text-accent-foreground")}>
                                  {slot.title.trim() || "Без названия"}
                                </span>
                                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                  {badge.show && <ContentTypeBadge category={category ?? "unknown"} label={badge.label} showIcon={false} />}
                                  {slotTargets(slot).map(({ platformKey, method }) => <PlatformLabel key={platformKey}
                                    label={publicationLabel(platformKey, method, platformLabels.get(platformKey) ?? platformKey)}
                                    platformKey={platformKey} />)}
                                  {slot.platforms.length === 0 && <span className="text-xs text-destructive">Площадки не выбраны</span>}
                                </span>
                                {slot.description && <span className="mt-1 line-clamp-1 whitespace-pre-line break-words text-xs text-muted-foreground">
                                  {slot.description}
                                </span>}
                              </button>
                            </h4>
                            <ChevronRight size={16} aria-hidden="true"
                              className={cn("mt-1 shrink-0 transition-transform", isSelected ? "rotate-90 text-accent-foreground" : "text-muted-foreground")} />
                          </div>
                          {slotErrors && <p className="mt-1.5 text-xs font-medium text-destructive">
                            {Object.values(slotErrors)[0]}
                          </p>}
                          {isSelected && <div className="mt-3 xl:hidden">
                            <SlotSettings slot={slot} platforms={platforms} instance="inline" errors={slotErrors ?? {}}
                              onUpdate={(changes) => updateSlot(slot.id, changes)}
                              onRemove={() => removeSlot(slot.id)}
                              onClose={() => setSelectedId(undefined)} />
                          </div>}
                        </div>
                      </li>;
                    })}
                  </ul> : <p className="px-3 py-3 text-xs text-muted-foreground md:px-4">Нет слотов</p>}
                </li>;
              })}
            </ol>
          </div>
          <div className="hidden border-s border-border/60 xl:block">
            <div className="sticky top-28 max-h-[calc(100vh-9rem)] overflow-y-auto p-3">
              {selected
                ? <SlotSettings slot={selected} platforms={platforms} instance="pane" errors={errors[selected.id] ?? {}}
                  onUpdate={(changes) => updateSlot(selected.id, changes)}
                  onRemove={() => removeSlot(selected.id)} />
                : <EmptyState compact icon={MousePointerClick} title="Слот не выбран"
                  description="Выберите слот в списке недели, чтобы изменить его настройки." />}
            </div>
          </div>
        </div>
      </fieldset>
    </Surface>
    <dialog ref={dialogRef} className="idea-dialog" aria-labelledby="template-dialog-title"
      aria-describedby="template-dialog-description" onClose={() => setDialog(undefined)}>
      <div className="dialog-heading">
        <h2 id="template-dialog-title">{dialogCopy?.title}</h2>
      </div>
      <p id="template-dialog-description">{dialogCopy?.description}</p>
      <div className="form-actions">
        <Button variant="ghost" onClick={() => setDialog(undefined)}>Продолжить редактирование</Button>
        <Button variant="outline" className={dialog === "cancel" ? "border-destructive text-destructive" : undefined}
          onClick={() => {
            if (dialog === "editorial") loadPreset(editorialSchedule);
            if (dialog === "restore") loadPreset(defaultSchedule);
            if (dialog === "cancel") { setDialog(undefined); cancel(); }
          }}>
          {dialogCopy?.confirm}
        </Button>
      </div>
    </dialog>
  </form>;
}
