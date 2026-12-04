import { useState } from "react";
import { Button } from "@/components/ui/button";
import { defaultSchedule, weekdays, type ScheduleSlot } from "@/lib/schedule-template";
import { formats, type Platform } from "@/lib/studio";

export function TemplateEditor({ initial, platforms, busy, save, cancel }: {
  initial: ScheduleSlot[]; platforms: Platform[]; busy: boolean; save: (draft: ScheduleSlot[]) => void; cancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [day, setDay] = useState(0);
  function update(id: string, changes: Partial<ScheduleSlot>) {
    setDraft((current) => current.map((slot) => slot.id === id ? { ...slot, ...changes } : slot));
  }
  return <form className="schedule-template-form idea-form" onSubmit={(event) => { event.preventDefault(); save(draft); }}>
    <fieldset disabled={busy}>
      <label htmlFor="template-day">День недели</label>
      <select id="template-day" value={day} onChange={(event) => setDay(Number(event.target.value))}>
        {weekdays.map((name, index) => <option value={index} key={name}>{name}</option>)}
      </select>
      {draft.filter((slot) => slot.day === day).map((slot) => <fieldset className="schedule-slot-edit" key={slot.id}>
        <legend>{slot.title || "Новый слот"}</legend>
        <div className="idea-form">
          <label htmlFor={`slot-title-${slot.id}`}>Название</label>
          <input id={`slot-title-${slot.id}`} required maxLength={100} value={slot.title} onChange={(e) => update(slot.id, { title: e.target.value })} />
          <label htmlFor={`slot-description-${slot.id}`}>Тема</label>
          <input id={`slot-description-${slot.id}`} maxLength={220} value={slot.description} onChange={(e) => update(slot.id, { description: e.target.value })} />
          <div className="schedule-slot-fields">
            <div className="idea-form">
              <label htmlFor={`slot-time-${slot.id}`}>Время (МСК)</label>
              <input id={`slot-time-${slot.id}`} type="time" required value={slot.time} onChange={(e) => update(slot.id, { time: e.target.value })} />
            </div>
            <div className="idea-form">
              <label htmlFor={`slot-format-${slot.id}`}>Формат</label>
              <select id={`slot-format-${slot.id}`} value={slot.format} onChange={(e) => update(slot.id, { format: e.target.value as ScheduleSlot["format"] })}>
                {Object.entries(formats).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </div>
          </div>
          <fieldset className="schedule-platform-options"><legend>Площадки</legend>
            {platforms.map(({ key, label }) => <label key={key}>
              <input type="checkbox" checked={slot.platforms.includes(key)} onChange={(e) => update(slot.id, {
                platforms: e.target.checked ? [...slot.platforms, key] : slot.platforms.filter((x) => x !== key),
              })} /> {label}
            </label>)}
          </fieldset>
          <Button variant="ghost" onClick={() => setDraft((current) => current.filter(({ id }) => id !== slot.id))}>Убрать слот</Button>
        </div>
      </fieldset>)}
      <div className="studio-actions schedule-template-actions">
        <Button variant="outline" disabled={draft.length >= 40} onClick={() => setDraft((current) => [...current, {
          id: crypto.randomUUID(), day, title: "Новый слот", description: "", time: "12:00", format: "post", platforms: [],
        }])}>Добавить слот</Button>
        <Button variant="ghost" onClick={() => setDraft(defaultSchedule)}>Восстановить типовой</Button>
        <Button variant="ghost" onClick={cancel}>Отмена</Button>
        <Button type="submit" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить шаблон"}</Button>
      </div>
    </fieldset>
  </form>;
}
