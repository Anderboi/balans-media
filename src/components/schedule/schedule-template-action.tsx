"use client";

import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useScheduleEditing } from "./schedule-editing";

export function ScheduleTemplateAction({ disabled = false }: { disabled?: boolean }) {
  const { editing, setEditing } = useScheduleEditing();
  if (editing) return null;
  return <Button variant="outline" disabled={disabled} className="ms-auto" onClick={() => setEditing(true)}>
    <Pencil size={16} aria-hidden="true" />Изменить шаблон недели
  </Button>;
}
