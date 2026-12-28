import { ChevronRight, ClipboardCheck, Layers, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ContentCategory } from "@/components/ui/content-type";
import type { SlotCompletion } from "@/lib/schedule-completion";
import type { ScheduleSlot as ScheduleSlotData } from "@/lib/schedule-template";
import { cn } from "@/lib/utils";
import { ScheduleActionMenu } from "./schedule-action-menu";
import { ScheduleCategoryIcon } from "./schedule-category-icon";

type ScheduleSlotProps = {
  board: boolean;
  slot: ScheduleSlotData;
  category: ContentCategory | null;
  formatLabel: string;
  platforms: { key: string; label: string }[];
  completion: SlotCompletion;
  publications?: ReactNode;
  dropState?: "available" | "blocked";
  isDropTarget?: boolean;
  disabled?: boolean;
  past?: boolean;
  selected?: boolean;
  onSelect: (trigger: HTMLButtonElement) => void;
  dropRef?: (element: Element | null) => void;
  onAssign: (trigger: HTMLButtonElement) => void;
  onRegister?: () => void;
  onCreate?: () => void;
};

export function ScheduleSlot({
  board, slot, category, formatLabel, platforms, completion, publications,
  dropState, isDropTarget, disabled, past, selected = false, onSelect, dropRef,
  onAssign, onRegister, onCreate,
}: ScheduleSlotProps) {
  const stateClass = isDropTarget ? "border-s-foreground bg-foreground/5 ring-1 ring-inset ring-foreground/25"
    : dropState === "available" ? "border-s-foreground bg-foreground/[0.03]"
      : dropState === "blocked" ? "border-dashed border-s-border bg-muted/15"
        : selected ? "border-s-accent-foreground bg-accent/5"
          : "border-s-transparent";
  const labels = (keys: string[]) => keys.map(key => platforms.find(p => p.key === key)?.label ?? key).join(" · ");
  const open = completion.freePlatforms.length > 0;
  const menu = onRegister ? [{ label: "Записать публикацию", icon: ClipboardCheck, opensDialog: true, onSelect: onRegister }] : [];
  const slotActions = board && !past && open
    ? [{ label: "Из резерва", icon: Layers, opensDialog: true, disabled, onSelect: onAssign }, ...menu] : menu;
  return <section ref={dropRef} tabIndex={-1} id={`schedule-slot-${slot.id}`} aria-labelledby={`schedule-slot-title-${slot.id}`}
    data-format={slot.format} data-disabled={disabled || undefined} data-selected={selected || undefined}
    data-drop={dropState === "available" ? "yes" : dropState === "blocked" ? "no" : undefined}
    data-over={isDropTarget || undefined} data-empty={!publications} data-past={past}
    className={cn("planner-slot border-s-2 transition-colors focus:outline-2 focus:-outline-offset-2 focus:outline-ring", stateClass)}>
    <h4 id={`schedule-slot-title-${slot.id}`}>
      <button type="button" onClick={event => onSelect(event.currentTarget)} aria-expanded={selected}
        title={slot.title + (slot.description ? " · " + slot.description : "")}
        aria-label={`${selected ? "Закрыть" : "Открыть"} детали публикации «${slot.title}» · ${slot.time}`}>
        <time>{slot.time}</time><ChevronRight size={14} aria-hidden="true" />
      </button>
    </h4>
    {!publications && <div className="planner-vacancy">
      <ScheduleCategoryIcon category={category} />
      <div>
        <button type="button" onClick={event => onSelect(event.currentTarget)} aria-expanded={selected}>{slot.title}</button>
        <p>{[slot.title !== formatLabel && formatLabel, labels(completion.freePlatforms)].filter(Boolean).join(" · ")}</p>
        {past && open && <small>Прошедшее время</small>}
      </div>
    </div>}
    {publications && <div className="planner-assigned">{publications}</div>}
    {completion.blockedPlatforms.length > 0 && <p className="planner-blocked">
      Занято несовместимым выпуском · {labels(completion.blockedPlatforms)}
    </p>}
    {open && <div className="planner-fill">
      {publications && <span className="text-xs text-muted-foreground">Свободно · {labels(completion.freePlatforms)}</span>}
      {onCreate && <Button variant="ghost" size="sm" disabled={disabled} aria-haspopup="dialog" onClick={onCreate}
        aria-label={`Добавить материал · ${slot.title}, ${slot.time}`}>
        <Plus size={16} strokeWidth={1.75} aria-hidden="true" /><span>Добавить</span>
      </Button>}
      {!board && !past && <Button className="planner-assign" size="sm" variant="outline" disabled={disabled}
        aria-haspopup="dialog" onClick={event => onAssign(event.currentTarget)}>
        <Layers size={16} aria-hidden="true" />Из резерва
      </Button>}
      <ScheduleActionMenu label={`Действия слота «${slot.title}»`} actions={slotActions} />
    </div>}
  </section>;
}
