"use client";

import { createContext, useContext } from "react";
import { zoneLabel } from "@/lib/workspace-settings";

export const ScheduleZone = createContext("Europe/Moscow");
export function Zone() {
  return <>{zoneLabel(useContext(ScheduleZone))}</>;
}
