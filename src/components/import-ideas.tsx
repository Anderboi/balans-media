"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { importCloudIdeas } from "@/app/idea-actions";
import { Button } from "@/components/ui/button";
import { guestMedia } from "@/lib/idea-board";
import { getLocalMedia, saveLocalMedia } from "@/lib/media-library";
import { importBatchSize, type Idea } from "@/lib/ideas";

export function ImportIdeas({ userId, candidates }: { userId: string; candidates: Idea[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  async function runImport() {
    setPending(true);
    setMessage(undefined);
    let inserted = 0;
    try {
      for (let offset = 0; offset < candidates.length; offset += importBatchSize) {
        const batch = candidates.slice(offset, offset + importBatchSize);
        const ids = new Set(batch.flatMap((idea) => idea.mediaIds ?? []));
        for (const id of ids) {
          const file = await getLocalMedia(guestMedia, id);
          if (file && !(await getLocalMedia(userId, id))) await saveLocalMedia([{ ...file, userId }]);
        }
        const result = await importCloudIdeas(userId, batch);
        if (result.error) throw new Error(result.error);
        inserted += result.inserted;
      }
      setMessage({ error: false, text: `Добавлено идей: ${inserted}.` });
    } catch (error) {
      const detail = error instanceof Error && error.message.startsWith("Сеанс")
        ? error.message
        : "Импорт прерван. Запустите его снова, чтобы перенести остальные идеи.";
      setMessage({ error: true, text: inserted ? `Добавлено идей: ${inserted}. ${detail}` : detail });
    } finally {
      setPending(false);
      router.refresh();
    }
  }

  return (
    <>
      {candidates.length > 0 && (
        <div className="import-panel">
          <p>На этом устройстве есть локальные идеи ({candidates.length}).</p>
          <Button variant="outline" onClick={runImport} disabled={pending}>
            {pending ? "Импортируем…" : "Импортировать идеи"}
          </Button>
        </div>
      )}
      {message && <p className={message.error ? "form-error" : "local-notice"} role={message.error ? "alert" : "status"}>{message.text}</p>}
    </>
  );
}
