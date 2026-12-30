"use client";

import { CalendarPlus, CircleCheck, Clock3, Settings2, Trash2 } from "lucide-react";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { ScheduleActionMenu, type ScheduleMenuAction } from "@/components/schedule/schedule-action-menu";
import styles from "./material-editor.module.css";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { savePublication } from "@/app/studio/publication-actions";
import { Button } from "@/components/ui/button";
import { displayDate, httpsLinkSchema, isPastPublicationDate, type Publication } from "@/lib/publications";
import { publicationMethodDefinition, publicationMethodsForFormat, type PublicationMethod } from "@/lib/publication-methods";
import type { Format } from "@/lib/studio";

type Mode = "plan" | "publish" | "method" | "reserve" | "deferred";

export function PublicationControl({ userId, itemId, platform, format, today, entry, onChange, disabled, onReturning, publishOnly, label, onRemove, primary, deferredAvailable }: {
  userId: string; itemId: string; platform: string; format: Format; today: string; entry?: Publication;
  onChange: (entry: Publication) => void;
  disabled?: boolean;
  label?: string;
  onRemove?: () => void;
  primary?: boolean;
  deferredAvailable?: boolean;
  publishOnly?: boolean;
  onReturning?: (returning: boolean) => void;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [deferred, setDeferred] = useState(false);
  const [date, setDate] = useState("");
  const [url, setUrl] = useState("");
  const [method, setMethod] = useState<PublicationMethod | null>(entry?.publication_method ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<string | null>(null);
  const saving = useRef(false);
  const controlsDisabled = pending || disabled;
  const prefix = publishOnly ? `missed-${entry?.id}` : `publication-${platform}`;
  const publishedLink = httpsLinkSchema.safeParse(entry?.published_url);
  const compatible = publicationMethodsForFormat(platform, format);
  const active = entry && entry.status !== "published" ? entry : null;
  const currentMethod = entry?.publication_method ?? null;
  const methodLabel = currentMethod ? publicationMethodDefinition(platform, currentMethod)?.label : undefined;
  const choosingMethod = mode === "method" || ((mode === "plan" || mode === "reserve") && !active);

  function open(next: Mode) {
    setError("");
    const planned = entry?.status === "scheduled" ? entry.scheduled_on : null;
    setDate(next === "publish" ? (publishOnly && planned ? planned : today) : planned && !isPastPublicationDate(planned, today) ? planned : "");
    setDeferred(!!entry?.platform_deferred);
    setUrl("");
    setMethod(currentMethod && compatible.some(({ method }) => method === currentMethod)
      ? currentMethod : compatible.length === 1 ? compatible[0].method : null);
    setMode(next);
  }

  async function submit(kind: Mode, day: string | null) {
    if (saving.current || disabled) return;
    if ((kind === "method" || ((kind === "plan" || kind === "reserve") && !active)) && !method) {
      setError("Выберите способ публикации.");
      return;
    }
    if (kind === "method" && !active) return;
    if (kind === "method" && method === currentMethod) {
      setMode(null);
      return;
    }
    if (kind === "deferred" && active?.status !== "scheduled") return;
    const id = active?.id ?? attempt.current ?? crypto.randomUUID();
    attempt.current = id;
    saving.current = true;
    setPending(true);
    setError("");
    const returning = kind === "plan" && !day && active?.status === "scheduled";
    if (returning) onReturning?.(true);
    try {
      const identity = { id, itemId, platformKey: platform, revision: active?.revision ?? null };
      const input = kind === "deferred" ? { ...identity, kind, enabled: !active?.platform_deferred }
        : kind === "method" ? { ...identity, kind, publicationMethod: method }
        : kind === "plan" || kind === "reserve"
          ? { ...identity, kind: "plan", date: kind === "reserve" ? null : day,
            platformDeferred: day && deferredAvailable ? deferred : undefined, publicationMethod: active ? undefined : method }
          : { ...identity, kind, date: day, url };
      const result = await savePublication(userId, input);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      onChange(result.data);
      attempt.current = null;
      setMode(null);
    } catch {
      setError("Не удалось сохранить выпуск. Попробуйте ещё раз.");
    } finally {
      if (returning) onReturning?.(false);
      saving.current = false;
      setPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "method" || mode === "reserve" || mode === "deferred") void submit(mode, null);
    else if (mode && date) void submit(mode, date);
  }

  const actualDate = entry?.published_on ? displayDate(entry.published_on, { day: "numeric", month: "long", year: "numeric" }) : "";
  const plannedDate = entry?.scheduled_on ? displayDate(entry.scheduled_on, { day: "numeric", month: "long", year: "numeric" }) : "";

  const scheduled = active?.status === "scheduled";
  const marked = scheduled && active.platform_deferred;
  const moved = marked && mode === "plan" && date !== active.scheduled_on;
  const titles = {
    plan: "Запланировать", reserve: "Добавить в резерв", publish: "Отметить опубликованным",
    method: "Способ публикации", deferred: marked ? "Снять отметку" : "Отложено на площадке",
  };
  const menu: ScheduleMenuAction[] = [];
  if (active && compatible.length) menu.push({ label: methodLabel ? "Изменить способ" : "Выбрать способ",
    icon: Settings2, disabled: controlsDisabled, onSelect: () => open("method"), opensDialog: true });
  if (!scheduled && entry?.status !== "published") menu.push({ label: titles.publish, icon: CircleCheck,
    disabled: controlsDisabled, onSelect: () => open("publish"), opensDialog: true });
  if (onRemove) menu.push({ label: "Удалить площадку", icon: Trash2, destructive: true,
    disabled: controlsDisabled, onSelect: onRemove, opensDialog: true });

  return (
    <div className={publishOnly ? "publication-control" : styles.controls} id={prefix}>
      {entry?.status === "published" && <p className={styles.help}>
        Опубликовано {actualDate}{" "}
        {publishedLink.success && <a className="folder-inline-link" href={publishedLink.data} target="_blank" rel="noreferrer">Открыть пост</a>}
        {" · "}<Link className="folder-inline-link" href="/archive">В архив</Link>
      </p>}
      {active?.status === "reserve" && <Link className="folder-inline-link" href="/schedule#schedule-reserve">Открыть резерв</Link>}
      {scheduled && !publishOnly && <div className={styles.row}>
        {deferredAvailable && <Button variant="ghost" size="sm" className="px-1" disabled={controlsDisabled} onClick={() => open("deferred")}>
          <Clock3 size={16} />{marked ? "Снять отметку" : "Уже отложено на площадке"}
        </Button>}
        <Link className="folder-inline-link" href={`/schedule?week=${active.scheduled_on}`}>График</Link>
      </div>}
      {marked && publishOnly && <p className={styles.help}>Отложено на площадке</p>}
      {marked && !publishOnly && <p className={styles.help}>После выхода подтвердите публикацию. Изменения здесь не передаются на площадку.</p>}
      <div className={styles.buttons}>
        {!publishOnly && <Button variant={primary && !scheduled ? "default" : "outline"} disabled={controlsDisabled}
          onClick={() => open("plan")}>
          <CalendarPlus size={16} />{entry?.status === "published" ? "Запланировать снова" : scheduled ? "Изменить план" : "Запланировать"}
        </Button>}
        {!active && compatible.length > 0 && <Button variant="outline" disabled={controlsDisabled} onClick={() => open("reserve")}>В резерв</Button>}
        {(scheduled || publishOnly) && <Button variant={marked ? "default" : "ghost"} disabled={controlsDisabled}
          onClick={() => open("publish")}>Подтвердить выход</Button>}
        {!!menu.length && !publishOnly && <ScheduleActionMenu label={`Действия · ${label}`} actions={menu} />}
      </div>
      {mode && <SchedulePlanningDialog id={prefix + "-dialog"} title={titles[mode]} description={label ?? methodLabel ?? platform}
        busy={pending} onClose={() => setMode(null)}>
        <form className="idea-form mt-0" onSubmit={handleSubmit}>
          {mode === "deferred" && <p>{marked
            ? "Дата в графике сохранится. Если нужно отменить отложенную публикацию, сделайте это на самой площадке."
            : `Подтвердите, что уже поставили выпуск в очередь на самой площадке на ${plannedDate}. 21·11 не отправит пост и не отметит его опубликованным.`}</p>}
          {(mode === "plan" || mode === "publish") && <>
            <label htmlFor={`${prefix}-date`}>{mode === "plan" ? "Дата в графике" : "Фактическая дата"}</label>
            <input id={`${prefix}-date`} type="date" required value={date} disabled={controlsDisabled}
              min={mode === "plan" ? today : undefined} max={mode === "publish" ? today : undefined}
              onChange={(event) => {
                setDate(event.target.value);
                if (marked) setDeferred(event.target.value === active.scheduled_on);
              }} />
          </>}
          {choosingMethod && (
            <>
              <label htmlFor={`${prefix}-method`}>Способ публикации</label>
              <select id={`${prefix}-method`} value={method ?? ""} disabled={controlsDisabled}
                onChange={(event) => setMethod(event.target.value ? event.target.value as PublicationMethod : null)}>
                <option value="" disabled>Выберите способ</option>
                {compatible.map(({ method, label }) => <option key={method} value={method}>{label}</option>)}
              </select>
              {mode === "method" && active?.status === "scheduled" &&
                <p className="mt-1 text-xs text-muted-foreground">Дата и слот в графике сохранятся.</p>}
              {compatible.length === 0 && <p className="form-error">Для этого формата и площадки нет совместимого способа.</p>}
            </>
          )}
          {mode === "plan" && deferredAvailable && !moved && (
            <div className={styles.toggle}>
              <input id={prefix + "-deferred"} type="checkbox" checked={deferred} disabled={controlsDisabled}
                onChange={event => setDeferred(event.target.checked)} />
              <label htmlFor={prefix + "-deferred"}>Уже отложено на площадке
                <span className="block">Отметка для учёта. Пост вы размещаете самостоятельно.</span>
              </label>
            </div>
          )}
          {marked && (mode === "plan" || mode === "method") && <p className={styles.help}>
            При переносе в резерв, смене даты или способа отметка снимется. Проверьте очередь на самой площадке.
          </p>}
          {mode === "publish" && (
            <>
              <label htmlFor={`${prefix}-url`}>Ссылка на опубликованный пост · необязательно</label>
              <input id={`${prefix}-url`} type="url" maxLength={2048} placeholder="https://"
                value={url} disabled={controlsDisabled} onChange={(event) => setUrl(event.target.value)} />
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <Button variant="ghost" disabled={pending} onClick={() => setMode(null)}>Отмена</Button>
            {mode === "plan" && <Button variant="outline" disabled={controlsDisabled} onClick={() => submit("plan", null)}>В резерв</Button>}
            <Button type="submit" disabled={controlsDisabled || ((mode === "plan" || mode === "publish") && !date) || (choosingMethod && !method)}>
              {pending ? "Сохраняем…" : mode === "deferred" ? marked ? "Снять отметку" : "Подтвердить" : mode === "method" ? "Сохранить способ" : mode === "reserve" ? "Сохранить в резерве" : "Сохранить"}
            </Button>
          </div>
        </form>
      </SchedulePlanningDialog>}
    </div>
  );
}
