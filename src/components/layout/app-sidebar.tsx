"use client";

import {
  Archive,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Images,
  Lightbulb,
  LogOut,
  Settings,
  Sun,
  type LucideIcon,
} from "lucide-react";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { signOut } from "@/app/auth/actions";
import { sections, type Section } from "@/lib/sections";

export const sectionIcons: Record<Section, LucideIcon> = {
  today: Sun,
  schedule: CalendarDays,
  studio: Clapperboard,
  ideas: Lightbulb,
  media: Images,
  archive: Archive,
  settings: Settings,
};

const navigationGroups = [
  {
    label: "Планирование",
    items: ["today", "schedule", "ideas"],
  },
  {
    label: "Производство",
    items: ["studio"],
  },
  {
    label: "Библиотека",
    items: ["media", "archive"],
  },
] as const satisfies readonly {
  label: string;
  items: readonly Section[];
}[];

interface AppSidebarProps {
  section: Section;
  signedIn: boolean;
}

export function AppSidebar({ section, signedIn }: AppSidebarProps) {
  const [expanded, setExpanded] = useState(false);

  const toggle = useRef<HTMLButtonElement>(null);
  const appearance = useRef<HTMLDetailsElement>(null);

  const Chevron = expanded ? ChevronUp : ChevronDown;

  useEffect(() => {
    const mobile = window.matchMedia("(width < 768px)");

    const collapse = () => {
      setExpanded(false);
    };

    mobile.addEventListener("change", collapse);

    return () => {
      mobile.removeEventListener("change", collapse);
    };
  }, []);

  function closeMenu() {
    if (appearance.current) {
      appearance.current.open = false;
    }

    if (!expanded) return;

    setExpanded(false);
    toggle.current?.focus();
  }

  function renderLink(key: Section) {
    const Icon = sectionIcons[key];

    return (
      <Link
        key={key}
        href={sections[key].href}
        onNavigate={closeMenu}
        aria-current={section === key ? "page" : undefined}
      >
        <Icon aria-hidden="true" size={20} strokeWidth={1.75} />

        <span>{sections[key].label}</span>
      </Link>
    );
  }

  return (
    <aside
      className="sidebar"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;

        if (appearance.current?.open) {
          appearance.current.open = false;
          appearance.current.querySelector("summary")?.focus();

          event.stopPropagation();
          return;
        }

        closeMenu();
      }}
    >
      <div className="brand-row">
        <Link className="brand" href="/" onNavigate={closeMenu}>
          <span className="brand-mark" aria-hidden="true">
            B
          </span>

          <span>
            Balans <span className="brand-media">Media</span>
          </span>
        </Link>

        <Button
          ref={toggle}
          className="sidebar-toggle"
          variant="ghost"
          aria-expanded={expanded}
          aria-controls="workspace-menu"
          onClick={() => setExpanded(!expanded)}
        >
          Меню
          <Chevron aria-hidden="true" size={16} strokeWidth={1.75} />
        </Button>
      </div>

      <div id="workspace-menu" className="sidebar-panel">
        <nav
          className="navigation sidebar-navigation"
          aria-label="Основная навигация"
        >
          {navigationGroups.map((group) => (
            <div className="sidebar-group" key={group.label}>
              <p className="sidebar-group-label">{group.label}</p>

              <div className="sidebar-group-items">
                {group.items.map(renderLink)}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <nav
            className="navigation sidebar-utilities"
            aria-label="Настройки приложения"
          >
            {renderLink("settings")}
          </nav>

          <details className="sidebar-appearance" ref={appearance}>
            <summary>
              <Sun aria-hidden="true" size={20} strokeWidth={1.75} />

              <span>Оформление</span>

              <ChevronDown
                className="appearance-chevron"
                aria-hidden="true"
                size={16}
                strokeWidth={1.75}
              />
            </summary>

            <div className="sidebar-theme-options">
              <ThemeSwitcher showLabels />
            </div>
          </details>

          <div className="sidebar-footer">
            <div className="sidebar-account">
              <span className="workspace-avatar" aria-hidden="true">
                B
              </span>

              <div>
                <strong>Balans</strong>
                <span>Личное пространство</span>
              </div>
            </div>

            {signedIn && (
              <form className="sign-out" action={signOut}>
                <Button variant="ghost" type="submit">
                  <LogOut aria-hidden="true" size={20} strokeWidth={1.75} />
                  Выйти
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
