"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { useForm } from "react-hook-form";
import { useEffect, useRef, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { changeLocalIdea, saveIdea } from "@/lib/idea-storage";
import { ideaFormSchema, type Idea, type IdeaInput } from "@/lib/ideas";
import { changeCloudIdea, createCloudIdea } from "@/app/idea-actions";

export function IdeaDialog({
  dialogRef, onSaved, categories, cloudUserId, editing, onClose,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  onSaved: () => void;
  cloudUserId?: string;
  categories?: string[];
  editing?: Idea;
  onClose: () => void;
}) {
  const lastAttempt = useRef<{ input: IdeaInput; id: string } | null>(null);
  const { register, getValues, setValue, handleSubmit, reset, clearErrors, setError, setFocus, formState } = useForm<IdeaInput>({
    resolver: zodResolver(ideaFormSchema),
    defaultValues: { title: "", note: "" },
  });
  const { errors, isSubmitting } = formState;

  useEffect(() => {
    reset({ title: editing?.title ?? "", note: editing?.note ?? "" });
    lastAttempt.current = null;
    if (editing) setFocus("title");
  }, [editing, reset, setFocus]);

  async function submit(input: IdeaInput) {
    clearErrors("root");
    try {
      if (editing) {
        if (cloudUserId) {
          const result = await changeCloudIdea(cloudUserId, {
            ...input, kind: "edit", id: editing.id, revision: editing.revision,
          });
          if (result.error) {
            setError("root", { message: result.error });
            return;
          }
        } else {
          await changeLocalIdea(editing, input);
        }
      } else if (cloudUserId) {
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
    } catch (error) {
      setError("root", { message: cloudUserId
        ? "Не удалось сохранить идею. Попробуйте ещё раз."
        : error instanceof Error && error.message.startsWith("Идея изменилась") ? error.message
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
      onClose={() => { reset(); clearErrors(); onClose(); }}
    >
      <div className="dialog-heading">
        <h2 id="idea-dialog-title">{editing ? "Редактировать идею" : "Новая идея"}</h2>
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
        {Boolean(categories?.length) && <div className="flex flex-wrap gap-2" aria-label="Добавить категорию в заметку">
          {categories?.map((name) => <Button key={name} variant="outline" disabled={isSubmitting} onClick={() => {
            const note = getValues("note") ?? "";
            const tag = "#" + name.replace(/\s+/g, "_");
            if (!note.split(/\s+/).includes(tag)) setValue("note", [note, tag].filter(Boolean).join(" "), { shouldDirty: true, shouldValidate: true });
          }}>#{name}</Button>)}
        </div>}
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
