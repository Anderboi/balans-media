"use client";

import { MoreHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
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

  const hintRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<number>(undefined);
  const [expanded, setExpanded] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);

  function dismissHint() {
    window.clearTimeout(timer.current);
    setHintVisible(false);
  }

  function leaveHint() {
    window.clearTimeout(timer.current);
    if (!triggerRef.current?.matches(":focus-visible")) {
      // Allow the pointer to cross the gap from the button to the hint.
      timer.current = window.setTimeout(dismissHint, 160);
    }
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    const hint = hintRef.current;
    if (!hintVisible || !hint) return;
    hint.showPopover();
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismissHint();
      }
    }
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("keydown", escape, true);
      if (hint.matches(":popover-open")) hint.hidePopover();
    };
  }, [hintVisible]);

  function open(last = false) {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!menu || !trigger) return;
    // The native toggle event is deferred. Move focus before the next keystroke.
    menu.showPopover({ source: trigger });
    const items = menuItems(menu);
    items[last ? items.length - 1 : 0]?.focus();
  }

  function close() {
    menuRef.current?.hidePopover();
    triggerRef.current?.focus({ preventScroll: true });
    dismissHint();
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
    if (event.key === " " && event.target instanceof HTMLAnchorElement) {
      event.preventDefault();
      event.target.click();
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
    <IconButton ref={triggerRef} label={label} title="" icon={MoreHorizontal} variant="ghost"
      aria-expanded={expanded} aria-describedby={id + "-hint"}
      onPointerEnter={(event) => {
        if (event.pointerType === "touch" || event.buttons || document.querySelector(".schedule-action-menu:popover-open")) return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setHintVisible(true), 320);
      }}
      onPointerLeave={leaveHint} onPointerDown={dismissHint} onPointerCancel={dismissHint}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible") && !menuRef.current?.contains(event.relatedTarget)) {
          setHintVisible(true);
        }
      }}
      onBlur={dismissHint}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        open(event.key === "ArrowUp");
      }}
      onClick={(event) => {
        event.preventDefault();
        if (menuRef.current?.matches(":popover-open")) close();
        else open();
      }}
      popoverTarget={id} aria-haspopup="menu" aria-controls={id} className="schedule-menu-trigger" style={{ anchorName: anchor }} />
    <div id={id} ref={menuRef} popover="auto" role="menu" aria-label={label} className="schedule-action-menu" style={{ positionAnchor: anchor }}
      onKeyDown={navigate}
      onBeforeToggle={(event) => {
        setExpanded(event.newState === "open");
        dismissHint();
      }}>
      {actions.map((action) => {
        const Icon = action.icon;
        const content = <><Icon size={16} strokeWidth={1.75} aria-hidden="true" /><span>{action.label}</span></>;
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
    <span id={id + "-hint"} ref={hintRef} role="tooltip" popover="manual"
      className="schedule-menu-hint" style={{ positionAnchor: anchor }}
      onPointerEnter={() => window.clearTimeout(timer.current)} onPointerLeave={leaveHint}>
      {actions.length === 1 ? "В меню — «" + actions[0].label + "»" : "Открыть меню действий"}
    </span>
  </>;
}
