import type { ReactNode } from "react";

import { AppSidebar } from "./app-sidebar";
import { sections, type Section } from "@/lib/sections";

interface WorkspaceShellProps {
  section: Section;
  signedIn: boolean;
  wide?: boolean;
  children: ReactNode;
}

export function WorkspaceShell({
  section,
  signedIn,
  wide = false,
  children,
}: WorkspaceShellProps) {
  return (
    <div className="workspace">
      <a className="skip-link" href="#main">
        К содержанию
      </a>

      <AppSidebar section={section} signedIn={signedIn} />

      <div className="workspace-body">
        <header className="workspace-bar">
          <div>
            <span>Рабочее пространство</span>

            <span className="crumb-divider" aria-hidden="true">
              /
            </span>

            <span>{sections[section].label}</span>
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
    </div>
  );
}
