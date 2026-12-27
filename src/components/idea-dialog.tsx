"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, X } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { useEffect, useRef, useState, type RefObject } from "react";
import { guestMedia, referenceLimit, tagKey, tagsIn, toggleTag } from "@/lib/idea-board";
import { makeLocalMedia, mediaAccept, saveLocalMedia, type LocalMedia } from "@/lib/media-library";
import type { IdeaDraft } from "./idea-capture";
import { IdeaReferences } from "./idea-references";
import { MediaPicker } from "./media-library";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { changeLocalIdea, saveIdea } from "@/lib/idea-storage";
import { ideaFormSchema, type Idea, type IdeaInput } from "@/lib/ideas";
import { changeCloudIdea, createCloudIdea } from "@/app/idea-actions";

export function IdeaDialog({
  dialogRef, onSaved, categories, cloudUserId, editing, draft, onClose,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  onSaved: () => void;
  cloudUserId?: string;
  categories?: string[];
  editing?: Idea;
  draft?: IdeaDraft;
  onClose: () => void;
}) {
  const lastAttempt = useRef<{ input: IdeaInput; id: string } | null>(null);
  const { register, control, setValue, handleSubmit, reset, clearErrors, setError, setFocus, formState } = useForm<IdeaInput>({
    resolver: zodResolver(ideaFormSchema),
    defaultValues: { title: "", note: "", mediaIds: [] },
  });
  const { errors, isSubmitting } = formState;

  const user = cloudUserId ?? guestMedia;
  const addMedia = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<LocalMedia[]>([]);
  const ids = useWatch({ control, name: "mediaIds" }) ?? [];
  const note = useWatch({ control, name: "note" }) ?? "";
  const tags = tagsIn(note);
  const accept = mediaAccept.image + "," + mediaAccept.video;

  function attach(rows: LocalMedia[], fresh: boolean) {
    const additions = rows.filter((item) => !ids.includes(item.id));
    if (ids.length + additions.length > referenceLimit) {
      setError("mediaIds", { message: "Можно прикрепить до восьми референсов." });
      return;
    }
    clearErrors("mediaIds");
    if (fresh) setPending((items) => [...items, ...additions]);
    setValue("mediaIds", [...ids, ...additions.map((item) => item.id)], { shouldDirty: true });
  }

  function attachFiles(files: FileList) {
    try {
      const rows = Array.from(files, (file) => makeLocalMedia(user, { file }));
      if (rows.some((row) => row.kind === "audio")) throw new Error();
      attach(rows, true);
    } catch { setError("mediaIds", { message: "Выберите непустые JPG, PNG, WebP, MP4, MOV, M4V или WebM." }); }
  }

  useEffect(() => {
    reset({ title: editing?.title ?? draft?.title ?? "", note: editing?.note ?? "", mediaIds: editing?.mediaIds ?? [] });
    lastAttempt.current = null;
    if (draft?.focusMedia) addMedia.current?.focus();
    else if (editing || draft) setFocus("title");
  }, [editing, draft, reset, setFocus]);

  async function submit(input: IdeaInput) {
    clearErrors("root");
    if (pending.length) {
      try { await saveLocalMedia(pending); }
      catch {
        setError("root", { message: "Не удалось добавить файлы в медиатеку. Проверьте свободное место в браузере." });
        return;
      }
    }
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
        const id = previous && JSON.stringify(previous.input) === JSON.stringify(input)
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
    draft?.onSaved();
    onSaved();
  }

  return (
    <dialog
      ref={dialogRef}
      className="idea-dialog idea-editor"
      aria-labelledby="idea-dialog-title"
      onCancel={(event) => { if (isSubmitting) event.preventDefault(); }}
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        setPending([]);
        reset({ title: "", note: "", mediaIds: [] });
        clearErrors();
        onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id="idea-dialog-title">{editing ? "Редактировать идею" : "Новая идея"}</h2>
        <IconButton icon={X} variant="ghost" label="Закрыть" disabled={isSubmitting} onClick={() => dialogRef.current?.close()} />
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
        <div className="idea-tags" aria-label="Категории идеи">
          {categories?.map((name) => <button type="button" key={name} disabled={isSubmitting}
            aria-pressed={tags.has(tagKey(name))}
            onClick={() => setValue("note", toggleTag(note, name), { shouldDirty: true, shouldValidate: true })}>
            {name}</button>)}
        </div>
        <p className="muted text-sm">Добавьте #тег в заметку или выберите категорию из настроек.</p>
        <fieldset className="idea-attachments" disabled={isSubmitting}
          onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
          onDrop={(event) => { event.preventDefault(); if (!isSubmitting) attachFiles(event.dataTransfer.files); }}>
          <legend>Визуальные референсы · {ids.length} из {referenceLimit}</legend>
          <IdeaReferences user={user} ids={ids} pending={pending} disabled={isSubmitting} detach={(id) => {
            setValue("mediaIds", ids.filter((key) => key !== id), { shouldDirty: true });
            setPending((items) => items.filter((item) => item.id !== id));
            clearErrors("mediaIds");
          }} />
          <input ref={fileInput} hidden type="file" accept={accept} multiple aria-label="Файлы референсов"
            onChange={(event) => {
              if (event.currentTarget.files) attachFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }} />
          <div className="flex flex-wrap gap-2">
            <Button ref={addMedia} variant="outline" disabled={ids.length >= referenceLimit} onClick={() => fileInput.current?.click()}>
              <Plus size={16} />С устройства
            </Button>
            <MediaPicker userId={user} accept={accept} multiple disabled={ids.length >= referenceLimit || isSubmitting}
              onChoose={(_, rows) => attach(rows, false)} />
          </div>
          <p className="muted text-xs">Перетащите сюда фото или видео. При сохранении новые файлы добавятся в медиатеку этого браузера. В облако они не отправляются.</p>
          {errors.mediaIds && <p role="alert" className="form-error">{errors.mediaIds.message}</p>}
        </fieldset>
        {errors.note && <p className="form-error" id="idea-note-error">{errors.note.message}</p>}
        {errors.root && <p className="form-error" role="alert">{errors.root.message}</p>}
        <div className="form-actions">
          <Button variant="ghost" disabled={isSubmitting} onClick={() => dialogRef.current?.close()}>Отмена</Button>
          <Button type="submit" busy={isSubmitting}>{isSubmitting ? "Сохраняем…" : "Сохранить идею"}</Button>
        </div>
      </form>
    </dialog>
  );
}
