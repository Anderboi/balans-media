export const sections = {
  today: { label: "Сегодня", href: "/" },
  schedule: { label: "График", href: "/schedule" },
  studio: { label: "Материалы", href: "/studio" },
  ideas: { label: "Идеи", href: "/ideas" },
  media: { label: "Медиатека", href: "/media" },
  archive: { label: "Архив", href: "/archive" },
  settings: { label: "Настройки", href: "/settings" },
} as const;

export type Section = keyof typeof sections;
export const otherSections = ["schedule", "studio", "ideas", "media", "archive", "settings"] as const;
