import { Search, X } from "lucide-react";
import { useRef } from "react";
import { IconButton } from "@/components/ui/icon-button";

export function matchesScheduleSearch(query: string, fields: string[]) {
  const normalize = (value: string) => value.toLocaleLowerCase("ru").replaceAll("ё", "е")
    .replace(/(?<![\p{L}\p{N}])вк(?![\p{L}\p{N}])/gu, "vk");
  const text = normalize(fields.join(" "));
  return normalize(query).trim().split(/\s+/).every((word) => text.includes(word));
}

export function ScheduleSearch({ label, placeholder, value, disabled, onChange }: {
  label: string;
  placeholder: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="schedule-search">
    <Search size={17} aria-hidden="true" />
    <input ref={input} type="search" aria-label={label} placeholder={placeholder}
      value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
    {value && <IconButton label="Очистить поиск" icon={X} variant="ghost" disabled={disabled}
      onClick={() => { onChange(""); input.current?.focus(); }} />}
  </div>;
}
