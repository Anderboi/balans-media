"use client";

import { createContext, useContext, type ReactNode } from "react";
import { zoneLabel } from "@/lib/workspace-settings";

export const ScheduleZone = createContext("Europe/Moscow");

export function ScheduleZoneProvider({ value, children }: { value: string; children: ReactNode }) {
  return <ScheduleZone.Provider value={value}>{children}</ScheduleZone.Provider>;
}

export function Zone() {
  return <>{zoneLabel(useContext(ScheduleZone))}</>;
}
