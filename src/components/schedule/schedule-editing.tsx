"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type ScheduleEditingValue = {
  editing: boolean;
  setEditing: (editing: boolean) => void;
};

const ScheduleEditingContext = createContext<ScheduleEditingValue | null>(null);

export function ScheduleEditingProvider({ children }: { children: ReactNode }) {
  const [editing, setEditing] = useState(false);
  return <ScheduleEditingContext.Provider value={{ editing, setEditing }}>{children}</ScheduleEditingContext.Provider>;
}

export function useScheduleEditing() {
  const value = useContext(ScheduleEditingContext);
  if (!value) throw new Error("useScheduleEditing must be used inside ScheduleEditingProvider");
  return value;
}
