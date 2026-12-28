"use client";

import { Plus, ChevronDown, Lightbulb, FileText, Video } from "lucide-react";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from "@/components/ui/sidebar";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const actions = [
  {
    id: "idea",
    label: "Новая идея",
    description: "Заметка или концепция",
    href: "/ideas",
    icon: Lightbulb,
  },
  {
    id: "material",
    label: "Материал",
    description: "Пост, статья, карусель",
    href: "/studio",
    icon: FileText,
  },
  {
    id: "video",
    label: "Видеоролик",
    description: "Создание видео",
    href: "/studio?format=video",
    icon: Video,
  },
] as const;

export function QuickCreateMenu({ signedIn, bottom = false }: { signedIn: boolean; bottom?: boolean }) {
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();

  const [open, setOpen] = useState(false);

  function create(action: (typeof actions)[number]) {
    const url = new URL(action.href, window.location.origin);

    url.searchParams.set("quickCreate", action.id);

    url.searchParams.set("quickRequest", crypto.randomUUID());

    setOpen(false);

    if (isMobile) {
      setOpenMobile(false);
    }

    router.push(url.pathname + url.search);
  }

  return (
    <SidebarMenu className="media-quick-create">
      <SidebarMenuItem>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <SidebarMenuButton
              type="button"
              tooltip="Создать"
              aria-label="Создать"
              className="media-sidebar-item media-quick-create-trigger"
            >
              <Plus size={20} strokeWidth={1.75} aria-hidden="true" />

              <span className="media-sidebar-label">Создать</span>

              <ChevronDown
                size={16}
                strokeWidth={1.75}
                aria-hidden="true"
                className="media-quick-create-chevron"
              />
            </SidebarMenuButton>
          </PopoverTrigger>

          <PopoverContent
            side={bottom ? "top" : isMobile ? "bottom" : "right"}
            align={bottom ? "center" : "start"}
            sideOffset={12}
            collisionPadding={12}
            aria-label="Создание контента"
            className="media-quick-create-popover"
          >
            <p className="media-quick-create-title">Создать</p>

            <div className="media-quick-create-actions">
              {actions.map((action) => {
                const Icon = action.icon;

                const disabled = !signedIn && action.id !== "idea";

                return (
                  <button
                    key={action.id}
                    type="button"
                    disabled={disabled}
                    className="media-quick-create-action"
                    onClick={() => create(action)}
                  >
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />

                    <span className="media-quick-create-text">
                      <strong>{action.label}</strong>

                      <small>
                        {disabled
                          ? "Требуется рабочая область"
                          : action.description}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
