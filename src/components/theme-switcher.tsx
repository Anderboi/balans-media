"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { themeKey, parseTheme, type Theme } from "@/lib/theme";

const choices = [
  ["light", "Светлая", Sun],
  ["dark", "Тёмная", Moon],
  ["system", "Системная", Monitor],
] as const;

function applyTheme(theme: Theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(themeKey));
}

function subscribe(refresh: () => void) {
  function sync(event: StorageEvent) {
    if (event.key === themeKey || event.key === null) applyTheme(parseTheme(event.newValue));
  }
  window.addEventListener(themeKey, refresh);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(themeKey, refresh);
    window.removeEventListener("storage", sync);
  };
}

function choose(theme: Theme) {
  applyTheme(theme);
  try {
    if (theme === "system") localStorage.removeItem(themeKey);
    else localStorage.setItem(themeKey, theme);
  } catch {
    // A restricted browser can still change the current page.
  }
}

export function ThemeSwitcher({ showLabels = false }: { showLabels?: boolean }) {
  const theme = useSyncExternalStore(subscribe,
    () => parseTheme(document.documentElement.dataset.theme), () => "system");
  return (
    <fieldset className="theme-switcher">
      <legend className="sr-only">Тема оформления</legend>
      {choices.map(([value, label, Icon]) => (
        <label key={value}
         title={showLabels ? undefined : label}
         >
          <input type="radio" name="appearance" value={value} aria-label={label}
            checked={theme === value} onChange={() => choose(value)} />
          <Icon aria-hidden="true" size={showLabels ? 16 : 18} strokeWidth={1.75} />
          {showLabels && <span>{label}</span>}
        </label>
      ))}
    </fieldset>
  );
}
