export const templateVisibilityFilters = ["all", "active", "hidden"] as const;
export type TemplateVisibilityFilter = (typeof templateVisibilityFilters)[number];

export const templateVisibilityFilterLabels: Record<TemplateVisibilityFilter, string> = {
  all: "Все",
  active: "Активные",
  hidden: "Скрытые",
};

/** UI preference; it never changes the template registry or stored projects. */
export function templateVisibilityStorageKey(userId: string, workspaceId?: string) {
  return `balans:template-visibility:v1:${userId}:${workspaceId ?? "personal"}`;
}

export function parseHiddenTemplates(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { hidden?: unknown }).hidden)
        ? (parsed as { hidden: unknown[] }).hidden
        : [];
    return [...new Set(list.filter((value): value is string => typeof value === "string" && value.length > 0 && value.length <= 160))];
  } catch {
    return [];
  }
}

export function serializeHiddenTemplates(hidden: Iterable<string>): string {
  return JSON.stringify([...new Set(hidden)].sort());
}

export function isTemplateHidden(templateId: string, hidden: Iterable<string>): boolean {
  return new Set(hidden).has(templateId);
}

export function toggleHiddenTemplate(hidden: Iterable<string>, templateId: string): string[] {
  const next = new Set(hidden);
  if (next.has(templateId)) next.delete(templateId);
  else next.add(templateId);
  return [...next].sort();
}

export type TemplateVisibilityItem = { id: string; archived?: boolean };

/** Archived user templates are not part of the available/active pool. */
export function activeTemplateCount(items: readonly TemplateVisibilityItem[], hidden: Iterable<string>): number {
  const set = new Set(hidden);
  return items.filter((item) => !item.archived && !set.has(item.id)).length;
}

export function filterTemplateItems<T extends TemplateVisibilityItem>(
  items: readonly T[], hidden: Iterable<string>, filter: TemplateVisibilityFilter,
): T[] {
  if (filter === "all") return [...items];
  const set = new Set(hidden);
  return items.filter((item) => !item.archived && (filter === "active" ? !set.has(item.id) : set.has(item.id)));
}

/**
 * Hidden templates are removed from the chooser. The current template stays
 * visible so an already saved project can be opened and exported.
 */
export function templateChoiceItems<T extends { id: string }>(
  items: readonly T[], hidden: Iterable<string>, currentId: string,
): T[] {
  const set = new Set(hidden);
  return items.filter((item) => !set.has(item.id) || item.id === currentId);
}
