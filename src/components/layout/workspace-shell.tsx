"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { AppSidebar } from "./app-sidebar";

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
            aria-label="Переключить боковую панель"
            title="Переключить боковую панель"
          />

          <div className="workspace-header-divider" aria-hidden="true" />

          <div className="workspace-breadcrumbs">
            <span>Рабочее пространство</span>

            <span className="crumb-divider" aria-hidden="true">
              /
            </span>

            <span>{sections[section].label}</span>
            {section === "studio" && studioSection && (
              <>
                <span className="crumb-divider" aria-hidden="true">
                  /
                </span>

                <span>{studioNavigation[studioSection].label}</span>
              </>
            )}
          </div>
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
