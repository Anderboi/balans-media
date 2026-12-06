import type { MissingSource } from "@/lib/video/edit-plan";

const kindLabels: Record<MissingSource["kind"], string> = {
  image: "фото", video: "видео", audio: "аудио", unknown: "исходник",
};

export function MissingSources({ sources }: { sources: MissingSource[] }) {
  if (!sources.length) return null;
  return <div className="form-error" role="status">
    <p>Недоступные исходники:</p>
    <ul className="missing-sources">
      {sources.map((source) => <li key={source.id}>
        <strong>{source.status === "unselected" ? "Файл не выбран" : source.name}</strong>
        {" · "}{source.status === "unselected" ? "слот" : kindLabels[source.kind]}
        {" · "}{source.references.join(", ")}. {source.action}
      </li>)}
    </ul>
  </div>;
}

export function SourcesStatus({ restoring, allAvailable }: { restoring: boolean; allAvailable: boolean }) {
  if (restoring) return <p className="muted" role="status">Исходники восстанавливаются…</p>;
  if (!allAvailable) return null;
  return <p className="muted" role="status">Все обязательные исходники доступны.</p>;
}
