"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, ChevronLeft, ChevronRight, Copy, Pencil, Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { correctPublication, reuseMaterial } from "@/app/archive-actions";
import { archiveHref, archivePageSize, groupArchive, type ArchiveFilters, type ArchiveResult, type ArchiveRow } from "@/lib/archive";
import { copyLocalSources } from "@/lib/carousel-files";
import { publicationLabel } from "@/lib/publication-methods";
import { displayDate, httpsLinkSchema } from "@/lib/publications";
import { materialCountLabel, releaseCountLabel } from "@/lib/schedule-grouping";
import { formats, type Platform } from "@/lib/studio";
import { ScheduleCover } from "./schedule/schedule-cover";
import { Button, buttonVariants } from "./ui/button";
import { IconButton } from "./ui/icon-button";
import { PlatformLabel } from "./ui/platform-label";

function SearchButton() {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending}><Search size={16} />{pending ? "Ищем…" : "Найти"}</Button>;
}

function ArchiveSearch({ filters, platforms }: { filters: ArchiveFilters; platforms: Platform[] }) {
  return <Form action="/archive" className="archive-search" role="search">
    <div className="archive-query">
      <input type="search" name="q" aria-label="Поиск по архиву" placeholder="Название, текст, хештег или ссылка"
        maxLength={160} defaultValue={filters.q} />
      <SearchButton />
    </div>
    <div className="archive-fields">
      <label>Площадка
        <select name="platform" defaultValue={filters.platform}>
          <option value="">Все площадки</option>
          {platforms.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label>Формат
        <select name="format" defaultValue={filters.format}>
          <option value="">Все форматы</option>
          {Object.entries(formats).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <label>С даты<input type="date" name="from" defaultValue={filters.from} /></label>
      <label>По дату<input type="date" name="to" defaultValue={filters.to} /></label>
      <label>Ссылка
        <select name="link" defaultValue={filters.link}>
          <option value="">Все выпуски</option><option value="yes">Со ссылкой</option><option value="no">Без ссылки</option>
        </select>
      </label>
    </div>
  </Form>;
}

function ReuseButton({ userId, history, matches }: { userId: string; history: ArchiveRow[]; matches: ArchiveRow[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");
  const first = history[0];
  const options = [...new Map(history.map((entry) => [entry.platform_key, entry.platform.label]))];
  const format = first.material.format;

  async function create(values: FormData) {
    if (busy || created) return;
    setBusy(true);
    setError("");
    try {
      const result = await reuseMaterial(userId, {
        source: first.item_id, title: values.get("title"), platforms: values.getAll("platform"),
        carouselUrl: values.get("carouselUrl"),
      });
      if (!result.id) { setError(result.error ?? "Не удалось создать черновик."); return; }
      setCreated(result.id);
      if (format === "carousel" || format === "video") {
        try { await copyLocalSources(userId, first.item_id, result.id); }
        catch { setError("Черновик создан. Локальные файлы потребуется подключить заново."); return; }
      }
      router.push("/studio/" + result.id);
    } catch {
      setError("Соединение прервалось. Перед повтором проверьте черновики Studio.");
    } finally { setBusy(false); }
  }

  return <>
    <Button variant="outline" className="archive-reuse" onClick={() => dialog.current?.showModal()}>
      <Copy size={16} />Использовать снова
    </Button>
    <dialog ref={dialog} className="idea-dialog" aria-label="Повторное использование" onCancel={(e) => { if (busy) e.preventDefault(); }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-2xl">Новый черновик</h2>
        <IconButton icon={X} variant="ghost" label="Закрыть" disabled={busy} onClick={() => dialog.current?.close()} />
      </div>
      {error && <p className="form-error my-3" role="alert">{error}</p>}
      {created ? <Link data-slot="button" className={buttonVariants()} href={"/studio/" + created}>Открыть созданную копию</Link> :
        <form className="archive-copy" onSubmit={(e) => { e.preventDefault(); void create(new FormData(e.currentTarget)); }}>
          <p>В Studio появится отдельная копия текущей версии материала. Даты, ссылки на публикации и назначения останутся у оригинала.</p>
          <label>Название
            <input name="title" required maxLength={160} disabled={busy} defaultValue={"Копия · " + first.material.title.slice(0, 152)} />
          </label>
          {first.needsSource && <label>У этой карусели нет исходников. Добавьте ссылку на слайды
            <input type="url" name="carouselUrl" required placeholder="https://…" disabled={busy} />
          </label>}
          <fieldset disabled={busy}>
            <legend>Скопировать тексты и хештеги</legend>
            {options.map(([key, label]) => <label className="archive-option" key={key}>
              <input type="checkbox" name="platform" value={key} defaultChecked={matches.some((row) => row.platform_key === key)} />
              <PlatformLabel className="text-sm text-foreground" platformKey={key} label={label} />
            </label>)}
          </fieldset>
          <p>Внешние ссылки и локальные исходники останутся общими. Для повторного выхода назначьте публикации в Studio.</p>
          <Button type="submit" disabled={busy}>{busy ? "Создаём…" : "Создать копию в Studio"}</Button>
        </form>}
    </dialog>
  </>;
}

function CorrectFact({ entry, userId }: { entry: ArchiveRow; userId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label);
  async function save(values: FormData) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await correctPublication(userId, {
        id: entry.id, revision: entry.revision, date: values.get("date"), url: String(values.get("url")).trim() || null,
      });
      if (result.error) setError(result.error);
      else dialog.current?.close();
    } catch { setError("Не удалось сохранить. Обновите архив."); }
    finally { setBusy(false); }
  }
  return <>
    <IconButton variant="ghost" icon={Pencil} label={"Исправить дату или ссылку · " + name}
      onClick={() => { setError(""); dialog.current?.showModal(); }} />
    <dialog ref={dialog} className="idea-dialog" aria-label="Исправить публикацию" onCancel={(e) => { if (busy) e.preventDefault(); }}>
      <h2 className="font-serif">Исправить публикацию</h2>
      <form className="archive-copy" onSubmit={(e) => { e.preventDefault(); void save(new FormData(e.currentTarget)); }}
        onReset={() => dialog.current?.close()}>
        <p>{entry.material.title} · {name}</p>
        <label>Дата выхода<input type="date" name="date" required defaultValue={entry.published_on ?? ""} disabled={busy} /></label>
        <label>Ссылка на публикацию · необязательно
          <input type="url" name="url" maxLength={2048} placeholder="https://…" defaultValue={entry.published_url ?? ""} disabled={busy} />
        </label>
        <p>Дата в плане и статус «Опубликовано» сохранятся.</p>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="reset" variant="ghost" disabled={busy}>Отмена</Button>
          <Button type="submit" disabled={busy}>Сохранить</Button>
        </div>
      </form>
    </dialog>
  </>;
}

function Release({ entry, userId }: { entry: ArchiveRow; userId?: string }) {
  const url = httpsLinkSchema.safeParse(entry.published_url);
  const date = entry.published_on;
  return <li>
    {date && <time dateTime={date}>{displayDate(date, { day: "numeric", month: "short", year: "numeric" })}</time>}
    <PlatformLabel label={publicationLabel(entry.platform_key, entry.publication_method, entry.platform.label)}
      className="text-sm text-foreground" platformKey={entry.platform_key} />
    <div className="archive-link">{url.success ? <a href={url.data} target="_blank" rel="noreferrer">Открыть пост <ArrowUpRight size={15} /></a>
      : <span className="muted">Без ссылки</span>}
      {userId && <CorrectFact key={entry.revision} entry={entry} userId={userId} />}
    </div>
  </li>;
}

export function ArchiveView({ userId, result, filters, platforms, needsMigration }: {
  userId: string; result: ArchiveResult | null; filters: ArchiveFilters; platforms: Platform[]; needsMigration: boolean;
}) {
  const pageCount = Math.ceil((result?.materials ?? 0) / archivePageSize);
  const invalid = filters.from && filters.to && filters.from > filters.to;
  const filtered = archiveHref(filters, 1) !== "/archive";
  return <section className="archive-panel" aria-label="Архив публикаций">
    {needsMigration ? <p className="muted">Для поиска и повторного использования примените миграцию архива.</p>
      : <ArchiveSearch key={archiveHref(filters, filters.page)} filters={filters} platforms={platforms} />}
    {result && !invalid && <header>
      <p role="status">{materialCountLabel(result.materials)} · {releaseCountLabel(result.releases)}</p>
      {(filtered || filters.page > 1) && <Link href="/archive">Сбросить фильтры</Link>}
    </header>}
    {invalid ? <p role="alert" className="form-error">Дата начала должна быть не позже даты окончания. <Link href="/archive">Сбросить</Link></p>
      : !result ? <p role="alert" className="form-error">Не удалось загрузить архив. Обновите страницу.</p>
      : !result.entries.length ? <p className="studio-empty">{filtered || filters.page > 1
        ? "Ничего не найдено. Попробуйте другой период или сбросьте фильтры."
        : "Здесь появятся выпуски, которые вы отметите опубликованными в графике или Studio."}</p>
      : groupArchive(result.entries).map(({ history, matches }) => {
        const first = matches[0];
        const rest = history.filter((row) => !row.matched);
        return <article key={first.item_id} className="archive-card">
          <ScheduleCover entry={first} className="size-16 rounded-xl" />
          <div className="min-w-0">
            <small>{formats[first.material.format]} · {releaseCountLabel(history.length)}</small>
            <h2><Link href={"/studio/" + first.item_id}>{first.material.title}</Link></h2>
            {first.excerpt && <p className="muted line-clamp-2 text-sm">{first.excerpt}</p>}
          </div>
          {!needsMigration && <ReuseButton key={archiveHref(filters, filters.page)} userId={userId} history={history} matches={matches} />}
          <div className="archive-records">
            <ul>{matches.slice(0, 3).map((row) => <Release key={row.id} userId={needsMigration ? undefined : userId} entry={row} />)}</ul>
            {matches.length > 3 && <details><summary>Ещё {releaseCountLabel(matches.length - 3)}</summary>
              <ul>{matches.slice(3).map((row) => <Release key={row.id} userId={needsMigration ? undefined : userId} entry={row} />)}</ul></details>}
            {rest.length > 0 && <details><summary>Другие выпуски материала вне фильтра · {rest.length}</summary>
              <ul>{rest.map((row) => <Release key={row.id} userId={needsMigration ? undefined : userId} entry={row} />)}</ul></details>}
          </div>
        </article>;
      })}
    {!needsMigration && pageCount > 1 && <nav aria-label="Страницы архива">
      {filters.page > 1 && <Link href={archiveHref(filters, filters.page - 1)}><ChevronLeft size={16} />Назад</Link>}
      <span>{filters.page} из {pageCount}</span>
      {filters.page < pageCount && <Link href={archiveHref(filters, filters.page + 1)}>Далее<ChevronRight size={16} /></Link>}
    </nav>}
  </section>;
}
