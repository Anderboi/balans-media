"use client";

import { MoreHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, type KeyboardEvent } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

export type ScheduleMenuAction = { label: string; icon: LucideIcon } & (
  { href: string; onSelect?: never } |
  { href?: never; onSelect: (trigger: HTMLButtonElement) => void; disabled?: boolean; destructive?: boolean; opensDialog?: boolean }
);

function menuItems(menu: HTMLElement) {
  return Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
}

export function ScheduleActionMenu({ label, actions }: {
  label: string;
  actions: ScheduleMenuAction[];
}) {
  const id = useId();
  const anchor = "--schedule-menu-" + id.replace(/[^a-z0-9_-]/gi, "");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  function close() {
    menuRef.current?.hidePopover();
    triggerRef.current?.focus({ preventScroll: true });
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = menuItems(event.currentTarget);
    const current = items.indexOf(document.activeElement as HTMLElement);
    const direction = event.key === "ArrowUp" ? -1 : 1;
    const next = (current + direction + items.length) % items.length;
    items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : next]?.focus();
  }

  if (!actions.length) return null;
  return <>
    <IconButton ref={triggerRef} label={label} icon={MoreHorizontal} variant="ghost"
      popoverTarget={id} aria-haspopup="menu" aria-controls={id} className="schedule-menu-trigger" style={{ anchorName: anchor }} />
    <div id={id} ref={menuRef} popover="auto" role="menu" aria-label={label} className="schedule-action-menu" style={{ positionAnchor: anchor }}
      onKeyDown={navigate} onToggle={(event) => {
        if (event.newState === "open") menuItems(event.currentTarget)[0]?.focus({ preventScroll: true });
      }}>
      {actions.map((action) => {
        const Icon = action.icon;
        const content = <><Icon size={16} aria-hidden="true" /><span>{action.label}</span></>;
        return action.href !== undefined
          ? <Link key={action.label} href={action.href} role="menuitem" tabIndex={-1} className="schedule-menu-item" onClick={close}>{content}</Link>
          : <button key={action.label} type="button" role="menuitem" tabIndex={-1}
            aria-disabled={action.disabled || undefined} aria-haspopup={action.opensDialog ? "dialog" : undefined}
            className={cn("schedule-menu-item", action.destructive && "text-destructive")}
            onClick={() => {
              const trigger = triggerRef.current;
              if (action.disabled || !trigger) return;
              close();
              action.onSelect(trigger);
            }}>{content}</button>;
      })}
    </div>
  </>;
}
