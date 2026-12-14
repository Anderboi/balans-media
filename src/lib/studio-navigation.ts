export const studioNavigation = {
  all: {
    label: "Все материалы",
    href: "/studio",
  },
  videos: {
    label: "Видеоролики",
    href: "/studio?format=video",
  },
  templates: {
    label: "Шаблоны",
    href: "/studio/templates",
  },
  lab: {
    label: "Motion Lab",
    href: "/studio/motion-lab",
  },
} as const;

export type StudioSection = keyof typeof studioNavigation;

export const studioNavigationItems = [
  "all",
  "videos",
  "templates",
  "lab",
] as const satisfies readonly StudioSection[];
