"use client";

import { DragDropProvider, DragOverlay, KeyboardSensor, useDraggable, useDroppable } from "@dnd-kit/react";
import { Archive, ChevronDown, GripVertical, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { displayDate } from "@/lib/publications";
import {
  assignedAutofillPositions, autofillChoices, canDropAutofillRelease,
  type AutofillPosition, type AutofillRelease, type AutofillSelection,
} from "@/lib/schedule-autofill";
import { cn } from "@/lib/utils";

const reserveTarget = "autofill-reserve";
const keyboard = KeyboardSensor.configure({ offset: 28 });
const dateLabel = (date: string) => displayDate(date, { day: "numeric", month: "long" });

type Choice = { release: AutofillRelease; source?: AutofillPosition };
type DragSource = { id: string; position: AutofillPosition };

function ReleaseRow({ position, release, choices, expanded, locked, eligible, accepts, onToggle, onEdit }: {
  position: AutofillPosition;
  release?: AutofillRelease;
  choices: Choice[];
  expanded: boolean;
  locked: boolean;
  eligible: boolean;
  accepts: (id: string) => boolean;
  onToggle: () => void;
  onEdit: (id: string) => void;
}) {
  const { ref: dropRef, isDropTarget } = useDroppable({
    id: position.id, disabled: locked, accept: ({ id }) => typeof id === "string" && accepts(id),
  });
  const { ref: dragRef, handleRef, isDragging } = useDraggable({
    id: release?.id ?? "empty:" + position.id, disabled: locked || !release,
  });
  const trigger = useRef<HTMLButtonElement>(null);
  const place = [position.label, position.slotTitle, dateLabel(position.date), position.time].join(", ");
  const editorId = "autofill-editor-" + position.id;

  function choose(id: string) {
    onEdit(id);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return <div ref={dropRef} className="autofill-target" data-position={position.id}
    data-eligible={eligible || undefined} data-hovered={isDropTarget || undefined}>
    <div key={release ? "assigned" : "empty"} ref={release ? dragRef : undefined}
      className={cn("autofill-release", !release && "autofill-release-empty")}
      data-dragging={isDragging || undefined}>
      {release && <button type="button" className="autofill-grip" ref={handleRef} disabled={locked}
        aria-label={"Перетащить «" + release.title + "» · " + place} aria-describedby="autofill-drag-instructions">
        <GripVertical size={17} aria-hidden="true" />
      </button>}
      <button type="button" ref={trigger} className="autofill-release-trigger" disabled={locked}
        aria-label={(release ? release.title : "Выбрать выпуск") + " · " + place}
        aria-expanded={expanded} aria-controls={expanded ? editorId : undefined} onClick={onToggle}>
        <span className="min-w-0">
          <span className="autofill-release-title">{release?.title ?? "Свободно"}</span>
          <span className="autofill-platform">{release?.label ?? position.label}</span>
          {release && (position.redistribute || position.missed) && <span className="autofill-platform">
            {!release.origin ? "Из резерва" : release.origin.slot === position.slot && release.origin.date === position.date ? "Без изменений"
              : `Перенос с ${dateLabel(release.origin.date)}, ${release.origin.time}${release.origin.title ? " · " + release.origin.title : ""}`}
          </span>}
        </span>
        {eligible && isDropTarget ? <span className="autofill-drop-action">{release ? "Обмен" : "Сюда"}</span>
          : release ? <ChevronDown className={cn("autofill-chevron", expanded && "rotate-180")} size={15} aria-hidden="true" />
          : <Plus className="autofill-chevron" size={17} aria-hidden="true" />}
      </button>
    </div>
    {expanded && <div id={editorId} className="autofill-picker">
      <label className="sr-only" htmlFor={"autofill-select-" + position.id}>Выпуск · {place}</label>
      <select id={"autofill-select-" + position.id} disabled={locked} value={release?.id ?? ""}
        onChange={(event) => choose(event.target.value)}>
        <option value="" disabled={!position.missed && Boolean(release?.origin)}>{release ? "Оставить место свободным" : "Выберите выпуск"}</option>
        {choices.map(({ release: option, source }) => <option key={option.id} value={option.id}>
          {option.title}{option.label !== position.label && " · " + option.label}
          {source && " — " + (release ? "обмен" : "перенос") + " с " + dateLabel(source.date) + ", " + source.time + " · " + source.slotTitle}
        </option>)}
      </select>
      {release && (!release.origin || position.missed) && <Button variant="ghost" disabled={locked} className="autofill-remove" onClick={() => choose("")}>Убрать</Button>}
    </div>}
  </div>;
}

function ReserveDrop({ locked, dragging }: { locked: boolean; dragging: boolean }) {
  const { ref, isDropTarget } = useDroppable({ id: reserveTarget, disabled: locked });
  return <div ref={ref} className="autofill-reserve-drop" data-eligible={dragging || undefined} data-hovered={isDropTarget || undefined}>
    <Archive size={17} aria-hidden="true" />
    <span>{isDropTarget ? "Отпустите, чтобы оставить в резерве" : "Перетащите сюда, чтобы оставить в резерве"}</span>
  </div>;
}

export function ScheduleAutofillBoard({ positions, releases, selection, locked, onDragStateChange, onEdit }: {
  positions: AutofillPosition[];
  releases: AutofillRelease[];
  selection: AutofillSelection;
  locked: boolean;
  onDragStateChange: (active: boolean) => void;
  onEdit: (position: AutofillPosition, id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string>();
  const [dragging, setDragging] = useState<DragSource>();
  const [announcement, setAnnouncement] = useState("");
  const assigned = assignedAutofillPositions(positions, selection);
  const byId = new Map(releases.map((release) => [release.id, release]));
  const days = new Map<string, Map<string, AutofillPosition[]>>();
  for (const position of positions) {
    const day = days.get(position.date) ?? new Map<string, AutofillPosition[]>();
    const rows = day.get(position.slot) ?? [];
    rows.push(position);
    day.set(position.slot, rows);
    days.set(position.date, day);
  }

  function accepts(target: AutofillPosition, id: string) {
    const source = assigned.get(id);
    return !!source && canDropAutofillRelease(target, selection, source, id);
  }

  function edit(position: AutofillPosition, id: string) {
    if (!id) setAnnouncement(position.missed ? "Выпуск оставлен на прежней дате." : "Выпуск оставлен в резерве.");
    else if (assigned.has(id) && selection[position.id] && selection[position.id] !== id) {
      setAnnouncement("Выпуски поменялись местами.");
    } else setAnnouncement("Предложение обновлено.");
    setExpanded(undefined);
    onEdit(position, id);
  }

  return <DragDropProvider sensors={(defaults) => defaults.map((sensor) => sensor === KeyboardSensor ? keyboard : sensor)}
    onDragStart={({ operation }) => {
      const id = operation.source?.id;
      const position = typeof id === "string" ? assigned.get(id) : undefined;
      if (!position || typeof id !== "string") return;
      onDragStateChange(true);
      setDragging({ id, position });
    }}
    onDragEnd={({ canceled, operation }) => {
      onDragStateChange(false);
      setDragging(undefined);
      const id = operation.source?.id;
      const targetId = operation.target?.id;
      if (canceled || locked || typeof id !== "string") return;
      if (targetId === reserveTarget) {
        const source = assigned.get(id);
        if (source && !byId.get(id)?.origin) edit(source, "");
        return;
      }
      const target = positions.find((position) => position.id === targetId);
      if (target && accepts(target, id)) edit(target, id);
    }}>
    <p className="sr-only" id="autofill-drag-instructions">Пробел — взять или отпустить, стрелки — переместить, Escape — отменить.</p>
    <p className="sr-only" role="status">{announcement}</p>
    <div className="autofill-scroll">
      <div className="autofill-board" aria-label="Предлагаемые назначения">
        {[...days].map(([date, day]) => <section key={date} className="autofill-day" aria-labelledby={"autofill-day-" + date}>
          <h3 className="autofill-day-heading" id={"autofill-day-" + date}>
            <span>{displayDate(date, { weekday: "long" })}</span><time dateTime={date}>{dateLabel(date)}</time>
          </h3>
          {[...day].map(([slot, rows]) => <section className="autofill-slot" key={slot} aria-labelledby={"autofill-slot-" + slot}>
            <h4 className="autofill-slot-heading" id={"autofill-slot-" + slot}><time>{rows[0].time}</time>{rows[0].slotTitle}</h4>
            <div className="autofill-releases">
              {rows.map((position) => {
                const choices = expanded === position.id
                  ? autofillChoices(position, selection, assigned).flatMap(({ id, source }) => {
                    const release = byId.get(id);
                    return release && (position.missed || !byId.get(selection[position.id] ?? "")?.origin || source || id === selection[position.id]) ? [{ release, source }] : [];
                  })
                  : [];
                return <ReleaseRow key={position.id} position={position} release={byId.get(selection[position.id] ?? "")}
                  expanded={expanded === position.id} locked={locked} choices={choices}
                  eligible={Boolean(dragging && canDropAutofillRelease(position, selection, dragging.position, dragging.id))}
                  accepts={(id) => accepts(position, id)} onEdit={(id) => edit(position, id)}
                  onToggle={() => setExpanded((current) => current === position.id ? undefined : position.id)} />;
              })}
            </div>
          </section>)}
        </section>)}
      </div>
    </div>
    {!(dragging && byId.get(dragging.id)?.origin) && releases.some((release) => !release.origin) && <ReserveDrop locked={locked} dragging={Boolean(dragging)} />}
    <DragOverlay dropAnimation={null}>
      {(source) => {
        const release = byId.get(String(source.id));
        return release ? <div className="autofill-release autofill-drag-preview" aria-hidden="true">
          <GripVertical className="mx-2 text-muted-foreground" size={17} />
          <span className="min-w-0 py-2 pr-3">
            <span className="autofill-release-title">{release.title}</span>
            <span className="autofill-platform">{release.label}</span>
          </span>
        </div> : null;
      }}
    </DragOverlay>
  </DragDropProvider>;
}
