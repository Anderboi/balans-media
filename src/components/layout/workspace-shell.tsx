"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { AppSidebar } from "./app-sidebar";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { studioNavigation, type StudioSection } from "@/lib/studio-navigation";
import { sections, type Section } from "@/lib/sections";

const SIDEBAR_COOKIE = "sidebar_state";
const SIDEBAR_EVENT = "media-sidebar-change";

let fallbackOpen = true;

function subscribe(callback: () => void) {
  window.addEventListener(SIDEBAR_EVENT, callback);

  return () => {
    window.removeEventListener(SIDEBAR_EVENT, callback);
  };
}

function getSnapshot() {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${SIDEBAR_COOKIE}=`));

  if (!cookie) return fallbackOpen;

  return cookie.split("=")[1] !== "false";
}

function getServerSnapshot() {
  return true;
}

function saveSidebarState(open: boolean) {
  fallbackOpen = open;

  document.cookie = `${SIDEBAR_COOKIE}=${open}; path=/; max-age=604800; SameSite=Lax`;

  window.dispatchEvent(new Event(SIDEBAR_EVENT));
}

interface WorkspaceShellProps {
  section: Section;
  signedIn: boolean;
  wide?: boolean;
  studioSection?: StudioSection;
  children: ReactNode;
}

export function WorkspaceShell({
  section,
  signedIn,
  wide = false,
  studioSection,
  children,
}: WorkspaceShellProps) {
  const open = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const breadcrumbs = [
    {
      label: "Рабочее пространство",
      href: "/",
    },
    {
      label: sections[section].label,
      href: sections[section].href,
    },
  ];

  if (section === "studio" && studioSection) {
    breadcrumbs.push({
      label: studioNavigation[studioSection].label,
      href: studioNavigation[studioSection].href,
    });
  }
  return (
    <SidebarProvider
      open={open}
      onOpenChange={saveSidebarState}
      className="media-workspace"
    >
      <a className="skip-link" href="#main">
        К содержанию
      </a>

      <AppSidebar
        section={section}
        signedIn={signedIn}
        studioSection={studioSection}
      />

      <div className="workspace-body">
        <header className="workspace-bar">
          <SidebarTrigger
            className="workspace-mobile-trigger"
            aria-label="Открыть меню"
            title="Открыть меню"
          />

          <nav className="workspace-breadcrumbs" aria-label="Хлебные крошки">
            <ol>
              {breadcrumbs.map((item, index) => {
                const current = index === breadcrumbs.length - 1;

                return (
                  <li key={index}>
                    {index > 0 && (
                      <ChevronRight
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="breadcrumb-separator"
                      />
                    )}

                    {current ? (
                      <span aria-current="page">{item.label}</span>
                    ) : (
                      <Link href={item.href}>{item.label}</Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        </header>

        <main
          id="main"
          className={wide ? "main-content main-content-wide" : "main-content"}
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}
