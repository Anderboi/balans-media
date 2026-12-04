"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { useForm } from "react-hook-form";
import { useRef, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { saveIdea } from "@/lib/idea-storage";
import { ideaFormSchema, type IdeaInput } from "@/lib/ideas";
import { createCloudIdea } from "@/app/idea-actions";

export function IdeaDialog({
  dialogRef, onSaved, cloudUserId,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  onSaved: () => void;
  cloudUserId?: string;
}) {
  const lastAttempt = useRef<{ input: IdeaInput; id: string } | null>(null);
  const { register, handleSubmit, reset, clearErrors, setError, formState } = useForm<IdeaInput>({
    resolver: zodResolver(ideaFormSchema),
    defaultValues: { title: "", note: "" },
  });
  const { errors, isSubmitting } = formState;

  async function submit(input: IdeaInput) {
    clearErrors("root");
    try {
      if (cloudUserId) {
        const previous = lastAttempt.current;
        const id = previous?.input.title === input.title && previous.input.note === input.note
          ? previous.id
          : crypto.randomUUID();
        lastAttempt.current = { id, input };
        const result = await createCloudIdea(cloudUserId, id, input);
        if (result.error) {
          setError("root", { message: result.error });
          return;
        }
      } else {
        await saveIdea(input);
      }
    } catch {
      setError("root", { message: cloudUserId
        ? "Не удалось сохранить идею. Попробуйте ещё раз."
        : "Не удалось сохранить идею. Проверьте доступ браузера к локальным данным." });
      return;
    }
    lastAttempt.current = null;
    reset();
    dialogRef.current?.close();
    onSaved();
  }

  return (
    <dialog
      ref={dialogRef}
      className="idea-dialog"
      aria-labelledby="idea-dialog-title"
      onCancel={(event) => { if (isSubmitting) event.preventDefault(); }}
    >
      <div className="dialog-heading">
        <h2 id="idea-dialog-title">Новая идея</h2>
        <Button variant="ghost" aria-label="Закрыть" disabled={isSubmitting} onClick={() => dialogRef.current?.close()}>
          <X size={20} />
        </Button>
      </div>
      <form className="idea-form" onSubmit={(event) => { void handleSubmit(submit)(event); }} noValidate>
        <label htmlFor="idea-title">Название</label>
        <input
          id="idea-title" placeholder="Например, свет в маленькой кухне" aria-required="true"
          aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? "idea-title-error" : undefined}
          {...register("title")}
        />
        {errors.title && <p className="form-error" id="idea-title-error">{errors.title.message}</p>}
        <label htmlFor="idea-note">Заметка <span>по желанию</span></label>
        <textarea
          id="idea-note" rows={4} placeholder="Мысль, источник или ссылка"
          aria-invalid={Boolean(errors.note)} aria-describedby={errors.note ? "idea-note-error" : undefined}
          {...register("note")}
        />
        {errors.note && <p className="form-error" id="idea-note-error">{errors.note.message}</p>}
        {errors.root && <p className="form-error" role="alert">{errors.root.message}</p>}
        <div className="form-actions">
          <Button variant="ghost" disabled={isSubmitting} onClick={() => dialogRef.current?.close()}>Отмена</Button>
          <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Сохраняем…" : "Сохранить идею"}</Button>
        </div>
      </form>
    </dialog>
  );
}
