"use client";

import {
  ChevronDown,
  Clapperboard,
  FileText,
  Video,
  Layers,
  FlaskConical,
  type LucideIcon,
} from "lucide-react";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Collapsible } from "radix-ui";

import {
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  useSidebar,
} from "@/components/ui/sidebar";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import {
  studioNavigation,
  studioNavigationItems,
  type StudioSection,
} from "@/lib/studio-navigation";

const studioIcons: Record<StudioSection, LucideIcon> = {
  all: FileText,
  videos: Video,
  templates: Layers,
  lab: FlaskConical,
};

interface StudioSidebarMenuProps {
  current?: StudioSection;
  onNavigate: () => void;
}

export function StudioSidebarMenu({
  current,
  onNavigate,
}: StudioSidebarMenuProps) {
  const { state, isMobile } = useSidebar();
  const pathname = usePathname();

  const [popoverOpen, setPopoverOpen] = useState(false);

  const compact = state === "collapsed" && !isMobile;

  const active = current !== undefined;

  function currentAttribute(key: StudioSection) {
    if (current !== key) return undefined;

    const href = studioNavigation[key].href.split("?")[0];

    return pathname === href ? "page" : "location";
  }

  function handleNavigate() {
    setPopoverOpen(false);
    onNavigate();
  }

  // Compact Sidebar

  if (compact) {
    return (
      <SidebarMenuItem>
        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
          <PopoverTrigger asChild>
            <SidebarMenuButton
              isActive={active}
              tooltip="Studio"
              aria-label="Разделы Studio"
              className="media-sidebar-item"
            >
              <Clapperboard size={20} strokeWidth={1.75} aria-hidden="true" />

              <span className="media-sidebar-label">Studio</span>
            </SidebarMenuButton>
          </PopoverTrigger>

          <PopoverContent
            side="right"
            align="start"
            sideOffset={12}
            collisionPadding={12}
            aria-label="Разделы Studio"
            className="media-studio-popover"
          >
            <p className="media-studio-popover-title">Studio</p>

            <nav aria-label="Разделы Studio">
              {studioNavigationItems.map((key) => {
                const item = studioNavigation[key];
                const Icon = studioIcons[key];

                return (
                  <Link
                    key={key}
                    href={item.href}
                    onNavigate={handleNavigate}
                    aria-current={currentAttribute(key)}
                    data-active={current === key}
                    className="media-studio-popover-item"
                  >
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />

                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </PopoverContent>
        </Popover>
      </SidebarMenuItem>
    );
  }

  // Expanded Sidebar and Mobile

  return (
    <Collapsible.Root asChild defaultOpen={active}>
      <SidebarMenuItem>
        <Collapsible.Trigger asChild>
          <SidebarMenuButton
            className="media-sidebar-item media-studio-trigger"
            data-studio-active={active}
          >
            <Clapperboard size={20} strokeWidth={1.75} aria-hidden="true" />

            <span className="media-sidebar-label">Studio</span>

            <ChevronDown
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="media-studio-chevron"
            />
          </SidebarMenuButton>
        </Collapsible.Trigger>

        <Collapsible.Content>
          <SidebarMenuSub className="media-studio-sub">
            {studioNavigationItems.map((key) => {
              const item = studioNavigation[key];

              return (
                <SidebarMenuSubItem key={key}>
                  <SidebarMenuSubButton
                    asChild
                    isActive={current === key}
                    className="media-studio-sub-item"
                  >
                    <Link
                      href={item.href}
                      aria-current={currentAttribute(key)}
                      onNavigate={handleNavigate}
                    >
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </Collapsible.Content>
      </SidebarMenuItem>
    </Collapsible.Root>
  );
}
