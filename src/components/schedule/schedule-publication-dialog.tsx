"use client";

import { Zone } from "./zone";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { registerPublishedMaterial } from "@/app/studio/direct-publication-actions";
import { Button } from "@/components/ui/button";
import { directPublicationRequest, type DirectPublicationRequest } from "@/lib/direct-publication";
import { displayDate } from "@/lib/publications";
import { publicationMethodsForFormat, type PublicationMethod } from "@/lib/publication-methods";
import type { ScheduleTarget } from "@/lib/schedule-completion";
import { slotTargets } from "@/lib/schedule-template";
import { formats, type Format, type Platform } from "@/lib/studio";

export type RegistrationSlot = ScheduleTarget & { revision: number; freePlatforms: string[] };
type Choice = { method: PublicationMethod | ""; url: string };
const titleExamples: Record<Format, string> = {
  article: "Как интерьер меняется вместе с вами",
  post: "Три детали современной кухни",
  carousel: "Пять решений для маленькой кухни",
  video: "Сидней Сити · обзор интерьера",
};

function publicationOptions(platforms: Platform[], format: Format, target?: RegistrationSlot) {
  const allowed = target ? slotTargets(target.slot) : [];
  return platforms.flatMap((platform) => {
    const slotTarget = allowed.find(({ platformKey }) => platformKey === platform.key);
    if (target && (!slotTarget || !target.freePlatforms.includes(platform.key))) return [];
    const methods = publicationMethodsForFormat(platform.key, format)
      .filter(({ method }) => !slotTarget?.method || method === slotTarget.method);
    return methods.length ? [{ platform, methods }] : [];
  });
}

function selectPlatform(option: ReturnType<typeof publicationOptions>[number]): Choice {
  return { method: option.methods.length === 1 ? option.methods[0].method : "", url: "" };
}
const control = "min-h-11 w-full rounded-control border border-input bg-card px-3 py-2 text-sm";

export function SchedulePublicationDialog({ userId, today, target, platforms, onClose, onSaved,
}: {
  userId: string;
  today: string;
  target?: RegistrationSlot;
  platforms: Platform[];
  onClose: () => void;
  onSaved: (calendarDay: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lastAttempt = useRef<{ signature: string; id: string }>(null);
  const pending = useRef(false);
  const [format, setFormat] = useState<Format>(target?.slot.format ?? "video");
  const [publishedOn, setPublishedOn] = useState(target && target.date < today ? target.date : today);
  const options = publicationOptions(platforms, format, target);
  const fixedPlatform = target && options.length === 1 ? options[0] : undefined;
  const [choices, setChoices] = useState<Partial<Record<string, Choice>>>(() => fixedPlatform
    ? { [fixedPlatform.platform.key]: selectPlatform(fixedPlatform) } : {});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const hasSelection = options.some(({ platform }) => choices[platform.key]);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
  }, []);

  function updateChoice(key: string, choice?: Choice) {
    setChoices((current) => ({ ...current, [key]: choice }));
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (Object.values(choices).some((choice) => choice?.method === "")) {
      setError("Выберите способ публикации для отмеченных площадок.");
      return;
    }
    const fields = new FormData(event.currentTarget);
    const input: Omit<DirectPublicationRequest, "requestId"> = {
      title: String(fields.get("title") ?? "").trim(),
      publishedOn,
      format,
      slot: target ? { id: target.slot.id, date: target.date, revision: target.revision } : null,
      targets: options.flatMap(({ platform }) => {
        const choice = choices[platform.key];
        return choice?.method ? [{ platformKey: platform.key, method: choice.method, url: choice.url.trim() || null }] : [];
      }),
    };
    if (publishedOn > today) {
      setError("Фактическая дата ещё не наступила.");
      return;
    }
    const signature = JSON.stringify(input);
    const previous = lastAttempt.current;
    const id = previous?.signature === signature ? previous.id : crypto.randomUUID();
    const parsed = directPublicationRequest.safeParse({ ...input, requestId: id });
    if (!parsed.success) {
      const index = parsed.error.issues.find((issue) => issue.path.at(-1) === "url")?.path[1];
      const invalidLink = typeof index === "number" ? input.targets[index] : undefined;
      setError(invalidLink
        ? `Проверьте HTTPS-ссылку для площадки «${platforms.find(({ key }) => key === invalidLink.platformKey)?.label}».`
        : "Проверьте дату и выбранные площадки.");
      return;
    }

    lastAttempt.current = { signature, id };
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await registerPublishedMaterial(userId, parsed.data);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      onSaved(target?.date ?? publishedOn);
      dialog.current?.close();
    } catch {
      setError("Не удалось подтвердить сохранение. Повторите отправку с теми же данными.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="register-publication-title"
    onCancel={(event) => { if (pending.current) event.preventDefault(); }} onClose={onClose}>
    <div className="dialog-heading">
      <h2 id="register-publication-title">Записать публикацию</h2>
      <Button variant="ghost" aria-label="Закрыть" disabled={saving} onClick={() => dialog.current?.close()}>
        <X size={20} aria-hidden="true" />
      </Button>
    </div>
    {target ? <div className="mt-2 rounded-card border border-border bg-muted/20 p-3">
      <p className="text-xs font-medium text-muted-foreground">По плану</p>
      <p className="mt-0.5 break-words text-sm font-medium">{target.slot.title}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {formats[format]} · {displayDate(target.date, { day: "numeric", month: "long" })}, {target.slot.time} <Zone />
      </p>
    </div> : <p className="mt-2 text-sm text-muted-foreground">Внеплановая публикация</p>}
    <form className="mt-4" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={saving} className="grid min-w-0 gap-4">
        <label className="grid gap-1 text-sm font-medium">
          <span>Что опубликовали <span className="font-normal text-muted-foreground">· необязательно</span></span>
          <input name="title" maxLength={160} placeholder={`Например, «${titleExamples[format]}»`} className={control}
            aria-describedby="register-publication-title-hint" />
          <span id="register-publication-title-hint" className="text-xs font-normal text-muted-foreground">
            Укажите название или тему. Если поле пустое, в графике будет «{target?.slot.title ?? "Внеплановая публикация"}».
          </span>
        </label>
        <div className={target ? "grid gap-4" : "grid gap-4 sm:grid-cols-2"}>
          {!target && <label className="grid gap-1 text-sm font-medium">
            Формат
            <select value={format} className={control} onChange={(event) => {
              setFormat(event.target.value as Format);
              setChoices({});
              setError("");
            }}>
              {Object.entries(formats).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>}
          <label className="grid gap-1 text-sm font-medium">
            Когда опубликовали
            <input type="date" required min="0001-01-01" max={today} value={publishedOn}
              className={`${control} max-w-60`} aria-describedby={target ? "register-publication-date-hint" : undefined}
              onChange={(event) => { setPublishedOn(event.target.value); setError(""); }} />
            {target && <span id="register-publication-date-hint" className="text-xs font-normal text-muted-foreground">
              Укажите день выхода. Запись появится в выбранном слоте графика.
            </span>}
          </label>
        </div>
        <fieldset className="grid min-w-0 gap-2">
          <legend className="mb-1 text-sm font-medium">Где опубликовали</legend>
          {!fixedPlatform && options.length > 0 && <p className="text-xs text-muted-foreground">
            Отметьте площадки, на которых материал уже вышел.
          </p>}
          {options.map((option) => {
            const { platform, methods } = option;
            const choice = choices[platform.key];
            const label = methods.length === 1 ? methods[0].label : platform.label;
            return <div key={platform.key} className="rounded-control border border-border bg-muted/10 px-3">
              {fixedPlatform ? <p className="py-3 text-sm font-medium">{label}</p>
                : <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={Boolean(choice)} className="size-4 shrink-0 accent-[var(--terra)]"
                    onChange={(event) => updateChoice(platform.key, event.target.checked ? selectPlatform(option) : undefined)} />
                  {label}
                </label>}
              {choice && <div className="grid gap-2 pb-3">
                {methods.length > 1 && <label className="grid gap-1 text-xs font-medium">
                  Способ публикации · {platform.label}
                  <select required value={choice.method} className={control}
                    onChange={(event) => updateChoice(platform.key, { ...choice, method: event.target.value as Choice["method"] })}>
                    <option value="" disabled>Выберите способ</option>
                    {methods.map(({ method, label }) => <option key={method} value={method}>{label}</option>)}
                  </select>
                </label>}
                <label className="grid gap-1 text-xs font-medium">
                  <span>Ссылка на публикацию · {platform.label} <span className="font-normal text-muted-foreground">· необязательно</span></span>
                  <input inputMode="url" maxLength={2048} placeholder="https://…" value={choice.url} className={control}
                    onChange={(event) => updateChoice(platform.key, { ...choice, url: event.target.value })} />
                </label>
              </div>}
            </div>;
          })}
          {options.length === 0 && <p className="text-sm text-muted-foreground">Нет доступных площадок для этого формата.</p>}
        </fieldset>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions flex-wrap">
        <Button variant="ghost" disabled={saving} onClick={() => dialog.current?.close()}>Отмена</Button>
        <Button type="submit" disabled={saving || !hasSelection}>
          {saving ? "Сохраняем…" : "Сохранить запись"}
        </Button>
      </div>
    </form>
  </dialog>;
}
