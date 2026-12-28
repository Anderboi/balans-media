/** Keep all drop destinations mounted during a drag, including earlier days. */
export function scheduleDaysToShow(
  days: string[], selected: string, layout: "day" | "list" | "week", dragging: boolean,
) {
  if (layout === "week") return days;
  const index = Math.max(0, days.indexOf(selected));
  const remaining = days.slice(index);
  if (dragging) return remaining.concat(days.slice(0, index));
  return layout === "day" ? remaining.slice(0, 1) : remaining;
}

export function selectedScheduleDay(days: string[], requested: string, matches: string[]) {
  if (matches.includes(requested)) return requested;
  return matches.find(day => day >= requested) ?? matches[0] ?? days[0];
}
