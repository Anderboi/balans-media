"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CalendarDays, Check, ChevronRight, Download, FolderOpen, Layers, Plus, Upload, X } from "lucide-react";
import { saveSettings } from "@/app/settings-actions";
import { listLocalMedia } from "@/lib/media-library";
import { publicationMethodsForPlatform } from "@/lib/publication-methods";
import { formats, type Format, type Platform } from "@/lib/studio";
import { backupSchema, defaultChannel, defaults, settingsSchema, zones, type Preferences } from "@/lib/workspace-settings";
import { LocalFolderSettings } from "./local-folder-settings";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";
import { PlatformLabel } from "./ui/platform-label";

const sections = [
  { label: "Площадки", icon: Layers },
  { label: "График и идеи", icon: CalendarDays },
  { label: "Файлы и копии", icon: FolderOpen },
];

function LocalStorageInfo({ user }: { user: string }) {
  const [summary, setSummary] = useState("Проверяем локальные файлы…");
  useEffect(() => {
    let live = true;
    listLocalMedia(user).then((items) => {
      if (!live) return;
      const copies = items.filter((row) => row.source instanceof File);
      const size = copies.reduce((sum, row) => sum + row.size, 0);
      setSummary("Ссылок на оригиналы — " + (items.length - copies.length) + ". Копий в браузере — " +
        copies.length + " (" + (size / 1048576).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " МБ).");
    }).catch(() => { if (live) setSummary("Не удалось прочитать локальную медиатеку."); });
    return () => { live = false; };
  }, [user]);
  return <section className="settings-card">
    <h2>Медиатека</h2><p>{summary}</p>
    <p>Очистка данных сайта удалит каталог и локальные копии. Храните оригиналы отдельно.</p>
    <Link href="/media">Управление файлами <ArrowUpRight size={16} /></Link>
  </section>;
}

type Snapshot = { settings: Preferences; revision: number };

export function SettingsPanel({ user, initial, platforms, ideaSettings }: {
  ideaSettings?: boolean;
  user: string; initial: Snapshot | null; platforms: Platform[];
}) {
  const [tab, setTab] = useState(initial ? (ideaSettings ? 1 : 0) : 2);
  const [saved, setSaved] = useState(initial ?? { settings: defaults, revision: 0 });
  const [draft, setDraft] = useState(saved.settings);
  const [category, setCategory] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.settings);
  const available = Boolean(initial && platforms.length);
  const valid = (settings: Preferences) => Object.keys(settings.channels).every((key) => platforms.some((row) => row.key === key));

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const confirmLink = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("a[href]") || event.ctrlKey || event.metaKey) return;
      if (!window.confirm("Выйти без сохранения настроек?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", confirmLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", confirmLink, true);
    };
  }, [dirty]);

  function change(next: Preferences) {
    setDraft(next);
    setMessage("");
    setError("");
  }

  function addCategory() {
    const name = category.trim().replace(/^#+/, "").trim();
    const next = { ...draft, categories: [...draft.categories, name] };
    if (!settingsSchema.safeParse(next).success) {
      setError("Укажите уникальное название до 40 символов. Можно добавить до 30 категорий.");
      return;
    }
    change(next);
    setCategory("");
  }

  async function save() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const settings = settingsSchema.parse(draft);
      const result = await saveSettings(user, saved.revision, settings);
      if (result.error || result.revision === undefined) {
        setError(result.error ?? "Не удалось сохранить настройки.");
        return;
      }
      setSaved({ settings, revision: result.revision });
      setDraft(settings);
      setMessage("Настройки сохранены");
    } catch { setError("Не удалось сохранить настройки. Повторите попытку."); }
    finally { setBusy(false); }
  }

  function download() {
    const blob = new Blob([JSON.stringify({ version: 1, settings: saved.settings }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "balans-settings.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function restore(file: File) {
    setBusy(true);
    try {
      if (file.size > 65536) throw new Error();
      const { settings } = backupSchema.parse(JSON.parse(await file.text()));
      if (!valid(settings)) throw new Error();
      change(settings);
      setMessage("Копия открыта. Проверьте вкладки и сохраните изменения.");
    } catch { setError("Файл не подходит. Выберите копию настроек Balans Media в формате JSON."); }
    finally { setBusy(false); }
  }

  return <div className="settings-panel">
    <nav aria-label="Разделы настроек">
      {sections.map(({ label, icon: Icon }, index) => <button key={label} type="button"
        aria-pressed={tab === index} onClick={() => setTab(index)}><Icon size={17} />{label}</button>)}
    </nav>
    {!available && <p className="form-error" role="alert">Не удалось загрузить настройки. Проверьте подключение и применение миграции настроек. Локальные файлы доступны.</p>}
    {tab === 0 && available && <section className="settings-card">
      <h2>Площадки в Studio</h2>
      <p>Выберите, что предлагать при добавлении площадки и импорте материала. Для импорта также нужен совместимый способ публикации. Текущие выпуски, резерв и шаблоны графика сохранятся.</p>
      <p>Имя аккаунта поможет выбрать нужную страницу. Пароли и подключение к соцсетям не нужны.</p>
      {platforms.map(({ key, label }) => {
        const channel = draft.channels[key] ?? defaultChannel;
        const update = (patch: Partial<typeof channel>) => change({ ...draft,
          channels: { ...draft.channels, [key]: { ...channel, ...patch } } });
        const supported = new Set<Format>(["article", "post", "carousel", ...publicationMethodsForPlatform(key).flatMap((row) => row.formats)]);
        const choices = (Object.keys(formats) as Format[]).filter((format) => supported.has(format));
        return <div className="settings-channel" key={key}>
          <details>
            <summary><ChevronRight size={16} /><span><PlatformLabel className="text-base font-medium text-foreground" platformKey={key} label={label} />
              {channel.account && <span className="muted ml-2">{channel.account}</span>}
              <small>{channel.enabled ? choices.filter((f) => !channel.hidden.includes(f)).map((f) => formats[f]).join(" · ") || "Форматы не выбраны" : "Скрыта в Studio"}</small>
            </span></summary>
            <fieldset disabled={busy}>
              <label>Имя аккаунта · необязательно
                <input className="settings-input" placeholder="@название" maxLength={80} value={channel.account}
                  onChange={(e) => update({ account: e.target.value })} />
              </label>
              <div className="flex flex-wrap gap-2">{choices.map((f) => {
                const checked = !channel.hidden.includes(f);
                return <button type="button" key={f} aria-pressed={checked} className="settings-chip"
                  onClick={() => update({ hidden: checked ? [...channel.hidden, f] : channel.hidden.filter((v) => v !== f) })}>
                  {checked && <Check size={15} />}{formats[f]}</button>;
              })}</div>
            </fieldset>
          </details>
          <button className="settings-switch" type="button" role="switch" disabled={busy} aria-label={label}
            aria-checked={channel.enabled} onClick={() => update({ enabled: !channel.enabled })} />
        </div>;
      })}
    </section>}
    {tab === 1 && <>
      {available && <section className="settings-card">
        <h2>Часовой пояс</h2>
        <select className="settings-input" disabled={busy} aria-label="Часовой пояс" value={draft.zone}
          onChange={(e) => change({ ...draft, zone: e.target.value })}>
          {Object.entries(zones).map(([id, label]) => <option key={id} value={id}>{label} · {id}</option>)}
        </select>
        <p>Определяет начало дня для всей рабочей области. Даты и часы в графике останутся прежними.</p>
      </section>}
      <section className="settings-card">
        <h2>Рубрики и расписание</h2>
        <p>Меняйте рубрики, описания и время выходов в недельном шаблоне. Новая версия действует с выбранной будущей недели.</p>
        <Link href="/schedule?edit=template">Изменить шаблон <ArrowUpRight size={16} /></Link>
        <Link href="/studio/templates">Видеошаблоны Studio <ArrowUpRight size={16} /></Link>
      </section>
      {available && <section className="settings-card">
        <h2>Категории идей</h2>
        <p>В окне идеи нажмите на категорию, чтобы добавить хештег к заметке. Удаление категории здесь сохранит старые заметки.</p>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addCategory(); }}>
          <input className="settings-input" disabled={busy} aria-label="Новая категория" maxLength={40} placeholder="Например, Портфолио"
            value={category} onChange={(e) => setCategory(e.target.value)} />
          <Button type="submit" disabled={busy || !category.trim()}><Plus size={16} />Добавить</Button>
        </form>
        <div className="flex flex-wrap gap-2">{draft.categories.map((name) => <span key={name} className="settings-chip">
          {name}<IconButton icon={X} label={"Убрать " + name} variant="ghost" disabled={busy}
            onClick={() => change({ ...draft, categories: draft.categories.filter((v) => v !== name) })} />
        </span>)}</div>
      </section>}
    </>}
    {tab === 2 && <>
      <LocalFolderSettings account={user} />
      <LocalStorageInfo user={user} />
      {available && <section className="settings-card">
        <h2>Копия настроек</h2>
        <p>JSON содержит сохранённые площадки, имена аккаунтов, форматы, категории и часовой пояс. Файлы, материалы и график в копию не входят.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={download}><Download size={16} />Скачать копию</Button>
          <Button variant="outline" disabled={busy || dirty} onClick={() => input.current?.click()}><Upload size={16} />Открыть копию</Button>
          <input type="file" hidden accept=".json" ref={input} aria-label="Копия настроек" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void restore(file);
          }} />
        </div>
      </section>}
    </>}
    {(dirty || error || message) && <footer>
      <span role={error ? "alert" : "status"} className={error ? "form-error" : "muted"}>{error || message || "Есть изменения"}</span>
      {dirty && <><Button variant="ghost" disabled={busy} onClick={() => change(saved.settings)}>Отменить</Button>
        <Button disabled={busy} onClick={() => void save()}>{busy ? "Сохраняем…" : "Сохранить"}</Button></>}
    </footer>}
  </div>;
}
