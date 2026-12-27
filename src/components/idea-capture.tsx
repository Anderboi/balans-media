"use client";

import { ChevronDown, ImagePlus, PencilLine, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { createCloudIdea } from "@/app/idea-actions";
import { saveIdea } from "@/lib/idea-storage";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";

export type IdeaDraft = {
  title: string;
  focusMedia: boolean;
  onSaved: () => void;
};

export function IdeaCapture({ user, expand, onAdded }: {
  user?: string;
  expand: (draft: IdeaDraft) => void;
  onAdded: () => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const attempt = useRef<{ id: string; title: string }>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  function finish() {
    attempt.current = null;
    setTitle("");
    setError("");
    onAdded();
  }

  async function addIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = title.trim();
    if (pending.current) return;
    if (!value) {
      setError("Введите название идеи.");
      input.current?.focus();
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const idea = { title: value, note: "" };
      if (user) {
        const id = attempt.current?.title === value ? attempt.current.id : crypto.randomUUID();
        attempt.current = { id, title: value };
        const result = await createCloudIdea(user, id, idea);
        if (result.error) { setError(result.error); return; }
        router.refresh();
      } else {
        await saveIdea(idea);
      }
      finish();
      setSaved(`Идея «${value}» добавлена.`);
    } catch {
      setError("Не удалось добавить идею. Попробуйте ещё раз.");
    } finally {
      pending.current = false;
      setBusy(false);
      input.current?.focus();
    }
  }

  return <form className="idea-capture" onSubmit={addIdea}>
    <label className="sr-only" htmlFor="quick-idea-title">Новая идея</label>
    <div className="idea-capture-fields">
      <PencilLine size={20} strokeWidth={1.75} aria-hidden className="hidden md:block" />
      <input ref={input} id="quick-idea-title" value={title} onChange={(event) => {
        setTitle(event.target.value);
        setError("");
        setSaved("");
      }} readOnly={busy} maxLength={160} required placeholder="Записать идею…" />
      <IconButton variant="ghost" label="Добавить референс" icon={ImagePlus} aria-haspopup="dialog"
        disabled={busy} onClick={() => expand({ title, focusMedia: true, onSaved: finish })} />
      <IconButton variant="ghost" label="Заметка и категории" icon={ChevronDown} aria-haspopup="dialog"
        disabled={busy} onClick={() => expand({ title, focusMedia: false, onSaved: finish })} />
      <Button type="submit" aria-label="Добавить идею" busy={busy}>
        <Plus size={18} strokeWidth={1.75} aria-hidden /><span className="hidden md:inline">Добавить</span>
      </Button>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <p role="status" className="mt-1 break-words text-sm text-success empty:hidden">{saved}</p>
  </form>;
}
