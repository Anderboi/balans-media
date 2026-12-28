"use client";

import {
  Archive,
  CalendarDays,
  Clapperboard,
  Images,
  Lightbulb,
  LogOut,
  Settings,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { StudioSidebarMenu } from "./studio-sidebar-menu";
import type { StudioSection } from "@/lib/studio-navigation";
import { QuickCreateMenu } from "./quick-create-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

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

const navigation = ["today", "schedule", "ideas", "studio", "media", "archive"] as const;

interface AppSidebarProps {
  section: Section;
  signedIn: boolean;
  studioSection?: StudioSection;
}

export function AppSidebar({
  section,
  signedIn,
  studioSection,
}: AppSidebarProps) {
  const { open, openMobile, isMobile, setOpenMobile, toggleSidebar } =
    useSidebar();

  const compact = !isMobile && !open;

  const ToggleIcon = isMobile ? X : compact ? PanelLeftOpen : PanelLeftClose;

  const toggleLabel = isMobile
    ? "Закрыть меню"
    : compact
      ? "Развернуть боковую панель"
      : "Свернуть боковую панель";

  function closeMobile() {
    if (isMobile) {
      setOpenMobile(false);
    }
  }

  function renderLink(key: Section) {
    if (key === "studio") {
      const current =
        section === "studio" ? (studioSection ?? "all") : undefined;

      return (
        <StudioSidebarMenu
          key={current ?? "studio-inactive"}
          current={current}
          onNavigate={closeMobile}
        />
      );
    }

    const Icon = sectionIcons[key];
    const active = section === key;

    return (
      <SidebarMenuItem key={key}>
        <SidebarMenuButton
          asChild
          isActive={active}
          tooltip={sections[key].label}
          className="media-sidebar-item"
        >
          <Link
            href={sections[key].href}
            aria-label={sections[key].label}
            aria-current={active ? "page" : undefined}
            onNavigate={closeMobile}
          >
            <Icon aria-hidden="true" size={20} strokeWidth={1.75} />

            <span className="media-sidebar-label">{sections[key].label}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <Sidebar collapsible="icon" variant="sidebar" className="media-sidebar">
      <SidebarHeader className="media-sidebar-header">
        <div className="media-sidebar-brand-row">
          <Link
            href="/"
            className="media-sidebar-brand"
            aria-label="21·11 Media — главная"
            onNavigate={closeMobile}
          >
            <span className="media-buro-logo" aria-hidden="true" />
            <span className="media-brand-name">Media</span>
          </Link>

          <Button
            type="button"
            variant="ghost"
            size="md"
            className="media-sidebar-brand-toggle"
            aria-label={toggleLabel}
            aria-expanded={isMobile ? openMobile : open}
            title={toggleLabel}
            onClick={toggleSidebar}
          >

            <ToggleIcon
              size={20}
              strokeWidth={1.75}
              aria-hidden="true"
              className="media-toggle-icon"
            />
          </Button>
        </div>

        <QuickCreateMenu signedIn={signedIn} />
      </SidebarHeader>

      <SidebarContent className="media-sidebar-content">
        <nav aria-label="Основная навигация">
          <SidebarGroup className="media-sidebar-group">
            <SidebarGroupContent>
              <SidebarMenu>{navigation.map(renderLink)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>

      <SidebarFooter className="media-sidebar-footer">
        <nav aria-label="Настройки приложения">
          <SidebarMenu>
            {renderLink("settings")}

            <SidebarMenuItem>
              <Popover>
                <PopoverTrigger asChild>
                  <SidebarMenuButton
                    tooltip="Оформление"
                    aria-label="Оформление"
                    className="media-sidebar-item"
                  >
                    <Sun aria-hidden="true" size={20} strokeWidth={1.75} />

                    <span className="media-sidebar-label">Оформление</span>
                  </SidebarMenuButton>
                </PopoverTrigger>

                <PopoverContent
                  side={isMobile ? "top" : "right"}
                  align="end"
                  sideOffset={12}
                  collisionPadding={12}
                  aria-label="Оформление"
                  className="media-appearance-popover"
                >
                  <p className="media-appearance-title">Оформление</p>

                  <ThemeSwitcher showLabels />
                </PopoverContent>
              </Popover>
            </SidebarMenuItem>
          </SidebarMenu>
        </nav>

        <div className="media-sidebar-account">
          <div className="media-account-info">
            <span className="workspace-avatar" aria-hidden="true">
              21
            </span>

            <div className="media-sidebar-label">
              <strong>21·11 Media</strong>
              <small>Личное пространство</small>
            </div>
          </div>

          {signedIn && (
            <SidebarMenu>
              <SidebarMenuItem>
                <form action={signOut}>
                  <SidebarMenuButton
                    type="submit"
                    tooltip="Выйти"
                    aria-label="Выйти"
                    className="media-sidebar-item"
                  >
                    <LogOut aria-hidden="true" size={20} strokeWidth={1.75} />

                    <span className="media-sidebar-label">Выйти</span>
                  </SidebarMenuButton>
                </form>
              </SidebarMenuItem>
            </SidebarMenu>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
