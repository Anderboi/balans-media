import { ArrowUpRight, FileText, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusLabel } from "@/components/ui/status-label";
import { displayDate } from "@/lib/publications";
import { formats } from "@/lib/studio";
import { groupLibraryItems, type LibraryItem } from "@/lib/studio-library";

const sections = [
  { key: "draft", label: "Черновики", empty: "Черновиков пока нет." },
  { key: "ready", label: "Готовые", empty: "Готовых материалов пока нет." },
  { key: "published", label: "Опубликованные", empty: "Опубликованных материалов пока нет." },
] as const;

export function StudioMaterialList({ items, packageNames, disabled, onRemove, zone }: {
  items: LibraryItem[];
  zone: string;
  packageNames: Map<string, string>;
  disabled: boolean;
  onRemove: (item: LibraryItem) => void;
}) {
  const groups = groupLibraryItems(items);
  const [selected, setSelected] = useState<keyof typeof groups>(() => groups.ready.length ? "ready" : "draft");
  const visible = groups[selected];
  return <>
    <div className="studio-actions mb-3" role="group" aria-label="Статус материала">
      {sections.map(({ key, label }) => <Button key={key} className="px-3 text-xs"
        variant={selected === key ? "default" : "outline"} aria-pressed={selected === key}
        onClick={() => setSelected(key)}>
        {label} <span className="tabular-nums">{groups[key].length}</span>
      </Button>)}
    </div>
    {visible.length ? <ul className="studio-list">
      {visible.map((item) => <li key={item.id}>
        <Link href={`/studio/${item.id}`}>
          <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
          <span className="grid grid-cols-1 items-center justify-items-start gap-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-2">
            <span className="min-w-0 max-w-full">
              <strong>{item.title}</strong>
              <small>{[formats[item.format], packageNames.get(item.package_id ?? ""),
                selected === "published" && item.lastPublished && displayDate(item.lastPublished, { day: "numeric", month: "short", year: "numeric" }),
              ].filter(Boolean).join(" · ")}</small>
              {selected === "ready" && item.schedule.map(({ date, time, platforms }) =>
                <small key={date + time} className="mt-1">
                  <time dateTime={time ? date + "T" + time : date} className="font-medium text-foreground">
                    {displayDate(date, { day: "numeric", month: "short", year: "numeric" })}
                    {time && `, ${time} ${zone}`}
                  </time>
                  {" · "}{platforms.join(" · ")}
                </small>)}
              {selected !== "published" && item.published > 0 &&
                <small>Опубликовано {item.published} из {item.total}</small>}
            </span>
            {selected === "published" ? <StatusLabel group="publication" status="published" />
              : selected === "ready" && item.schedule.length > 0 ? <StatusLabel group="publication" status="scheduled" />
              : <StatusLabel group="readiness" status={item.status} />}
          </span>
          <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </Link>
        <Button variant="ghost" className="studio-delete" disabled={disabled}
          aria-label={`Удалить материал «${item.title}»`} title="Удалить материал" onClick={() => onRemove(item)}>
          <Trash2 size={17} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </li>)}
    </ul> : <p className="studio-empty" role="status">{sections.find(({ key }) => key === selected)?.empty}</p>}
  </>;
}
