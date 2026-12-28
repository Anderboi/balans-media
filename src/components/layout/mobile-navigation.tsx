"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { sections, type Section } from "@/lib/sections";
import { sectionIcons } from "./app-sidebar";
import { QuickCreateMenu } from "./quick-create-menu";

export function MobileNavigation({ section, signedIn }: { section: Section; signedIn: boolean }) {
  const { openMobile, setOpenMobile } = useSidebar();
  const main = ["today", "schedule", "studio"] as const;
  function link(key: (typeof main)[number]) {
    const Icon = sectionIcons[key];
    return <Link href={sections[key].href} aria-current={section === key ? "page" : undefined}>
      <Icon size={19} strokeWidth={1.75} aria-hidden="true" />
      {sections[key].label}
    </Link>;
  }

  return <nav className="mobile-navigation" aria-label="Быстрый переход">
    {link("today")}
    {link("schedule")}
    <QuickCreateMenu bottom signedIn={signedIn} />
    {link("studio")}
    <button type="button" aria-expanded={openMobile} aria-haspopup="dialog"
      data-active={!main.some(key => key === section)} onClick={() => setOpenMobile(true)}>
      <Menu size={19} strokeWidth={1.75} aria-hidden="true" />
      Меню
    </button>
  </nav>;
}
