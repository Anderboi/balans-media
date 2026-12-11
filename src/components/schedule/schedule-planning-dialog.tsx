"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

export function SchedulePlanningDialog({ id, title, description, children, footer, drawer, busy, onClose }: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  drawer?: boolean;
  busy?: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  const titleId = id + "-title";
  const descriptionId = id + "-description";
  return <dialog ref={ref} id={id} className={cn("idea-dialog schedule-planning-dialog", drawer && "schedule-reserve-drawer")}
    aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
    onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={(event) => { if (!event.currentTarget.open) onClose(); }}>
    <header className="schedule-planning-header">
      <div className="min-w-0">
        <h2 id={titleId}>{title}</h2>
        {description && <p id={descriptionId}>{description}</p>}
      </div>
      <IconButton label="Закрыть" icon={X} variant="ghost" disabled={busy} onClick={() => ref.current?.close()} />
    </header>
    <div className="schedule-planning-body">{children}</div>
    {footer && <footer className="schedule-planning-footer">{footer}</footer>}
  </dialog>;
}
