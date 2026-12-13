"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type ScheduleEditingValue = {
  editing: boolean;
  setEditing: (editing: boolean) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
};

const ScheduleEditingContext = createContext<ScheduleEditingValue | null>(null);

export function ScheduleEditingProvider({ children, initialEditing = false }: { children: ReactNode; initialEditing?: boolean }) {
  const [editing, setEditing] = useState(initialEditing);
  const [busy, setBusy] = useState(false);
  return <ScheduleEditingContext.Provider value={{ editing, setEditing, busy, setBusy }}>
    {children}
  </ScheduleEditingContext.Provider>;
}

export function useScheduleEditing() {
  const value = useContext(ScheduleEditingContext);
  if (!value) throw new Error("useScheduleEditing must be used inside ScheduleEditingProvider");
  return value;
}
