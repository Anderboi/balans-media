import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export function StudioNav({ current }: { current: "videos" | "templates" | "lab" }) {
  return <nav aria-label="Разделы Studio" className="studio-actions" style={{ marginBlock: "0 24px" }}>
    {([["videos", "/studio?format=video", "Видеоролики"], ["media", "/media", "Медиатека"], ["templates", "/studio/templates", "Шаблоны"], ["lab", "/studio/motion-lab", "Motion Lab"]] as const)
      .map(([id, href, title]) => <Link key={id} href={href} aria-current={current === id ? "page" : undefined}
        className={buttonVariants({ variant: current === id ? "default" : "outline" })}>{title}</Link>)}
  </nav>;
}
