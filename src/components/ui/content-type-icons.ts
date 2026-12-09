import { AtSign, CircleDashed, FileText, Layers, Send, Video, type LucideIcon } from "lucide-react";
import type { ContentCategory } from "./content-type";

export const contentTypeIcons: Record<ContentCategory, LucideIcon> = {
  video: Video,
  stories: CircleDashed,
  article: FileText,
  telegram: Send,
  threads: AtSign,
  carousel: Layers,
};
