export const themeKey = "balans-media:theme";
export type Theme = "light" | "dark" | "system";

export function parseTheme(value: unknown): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

// Runs before paint. Never interpolate values from browser storage into HTML.
export const themeScript = `try {
  const theme = localStorage.getItem("${themeKey}");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}`;
