import { AtSign, Camera, Music2, Send, Video, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const platformIcons: Record<string, LucideIcon> = {
  instagram: Camera,
  telegram: Send,
  threads: AtSign,
  tiktok: Music2,
  youtube_shorts: Video,
};

type PlatformLabelProps = Omit<ComponentProps<"span">, "children"> & {
  label: string;
  platformKey?: string;
  showIcon?: boolean;
};

export function PlatformLabel({ label, platformKey, showIcon = true, className, ...props }: PlatformLabelProps) {
  const Icon = platformKey && Object.hasOwn(platformIcons, platformKey) ? platformIcons[platformKey] : undefined;
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground", className)} {...props}>
      {showIcon && Icon && <Icon size={13} className="shrink-0" aria-hidden="true" />}
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
}
