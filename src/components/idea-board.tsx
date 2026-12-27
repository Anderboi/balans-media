"use client";

import Link from "next/link";
import { ArrowUpRight, ChevronDown, Ellipsis, FileText, Info, LayoutGrid, List, Pencil, Plus, Search, Star, Trash2, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { startTransition, useOptimistic, useRef, useState, type ReactNode, type RefObject } from "react";
import { changeCloudIdea } from "@/app/idea-actions";
import { filterIdeas, guestMedia, ideaCategories, ideaExcerpt, sortIdeas, tagsIn, type IdeaSort } from "@/lib/idea-board";
import { changeLocalIdea } from "@/lib/idea-storage";
import type { Idea } from "@/lib/ideas";
import { formats } from "@/lib/studio";
import { IdeaCapture, type IdeaDraft } from "./idea-capture";
import { FilterDialog, initialFilters, sorting } from "./idea-filters";
import { IdeaMaterialDialog } from "./idea-material-dialog";
import { IdeaReferences } from "./idea-references";
import { ScheduleSearch } from "./schedule/schedule-search";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const noChanges: ReadonlyMap<string, boolean> = new Map();

function RelatedMaterials({ idea }: { idea: Idea }) {
  const items = idea.materials;
  if (!items?.length) return null;
  const arrow = <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden />;
  if (items.length === 1) {
    const item = items[0];
    return <Link className="idea-linked" href={`/studio/${item.id}`} title={item.title}
      aria-label={formats[item.format] + " · " + item.title}>{formats[item.format]} {arrow}</Link>;
  }
  return <Popover>
    <PopoverTrigger className="idea-linked" aria-label={"Материалы из идеи · " + idea.title}>
      Материалы · {items.length} {arrow}
    </PopoverTrigger>
    <PopoverContent align="end" className="ideas-popover" aria-label="Материалы из идеи">
      {items.map(item => <Link key={item.id} href={`/studio/${item.id}`}>
        <span><small className="block text-muted-foreground">{formats[item.format]}</small>{item.title}</span>{arrow}
      </Link>)}
    </PopoverContent>
  </Popover>;
}

export function IdeaBoard({ ideas, categories, user, zone, edit, remove, expand, heading, children }: {
  ideas: Idea[]; categories?: string[]; user?: string; zone?: string;
  edit: (idea: Idea) => void; remove: (idea: Idea) => void; expand: (draft: IdeaDraft) => void;
  heading: RefObject<HTMLHeadingElement | null>; children?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const search = useRef<HTMLDivElement>(null);
  const [favorites, setFavorites] = useState(false);
  const [list, setList] = useState(false);
  const [filters, setFilters] = useState(initialFilters);
  const { category, sort, stage, visual } = filters;
  const [converting, setConverting] = useState<Idea>();
  const [pending, markFavorite] = useOptimistic(noChanges, (current, change: { id: string; favorite: boolean }) =>
    new Map(current).set(change.id, change.favorite));
  const [error, setError] = useState("");
  const labels = new Map(ideaCategories(ideas, categories ?? []));
  const selected = category === "none" || labels.has(category) ? category : "";
  // Apply the requested value before filtering, including while server props refresh.
  const displayed = pending.size ? ideas.map((idea) => pending.has(idea.id)
    ? { ...idea, favorite: pending.get(idea.id) } : idea) : ideas;
  const visible = sortIdeas(filterIdeas(displayed, query, selected, favorites, visual, stage), sort);
  const date = new Intl.DateTimeFormat("ru-RU", { timeZone: zone ?? "Europe/Moscow", day: "numeric", month: "short" });

  function toggle(idea: Idea) {
    if (pending.has(idea.id)) return;
    setError("");
    const favorite = !idea.favorite;
    startTransition(async () => {
      markFavorite({ id: idea.id, favorite });
      try {
        if (user) {
          const result = await changeCloudIdea(user, { kind: "favorite", id: idea.id, revision: idea.revision, favorite });
          if (result.error) setError(`«${idea.title}». ${result.error}`);
        } else {
          await changeLocalIdea(idea, { title: idea.title, note: idea.note, favorite });
        }
      } catch {
        setError(`Не удалось обновить избранное для «${idea.title}». Проверьте соединение и повторите попытку.`);
      }
    });
  }

  function reset() {
    setQuery("");
    setSearchOpen(false);
    setFavorites(false);
    setFilters(initialFilters);
  }

  const chips = [
    { label: selected === "none" ? "Без категории" : labels.get(selected), clear: () => setFilters({ ...filters, category: "" }) },
    { label: stage === "all" ? "" : stage === "linked" ? "С материалами" : "Без материала", clear: () => setFilters({ ...filters, stage: "all" }) },
    { label: visual ? "С референсами" : "", clear: () => setFilters({ ...filters, visual: false }) },
  ].filter(chip => chip.label);

  return <div className="idea-board">
    <header className="ideas-header">
      <div className="flex items-center gap-1">
        <h1 ref={heading} tabIndex={-1}>Идеи</h1>
        <Popover>
          <PopoverTrigger asChild>
            <IconButton icon={Info} label="Где хранятся идеи и фото" variant="ghost" size="sm" className="text-muted-foreground" />
          </PopoverTrigger>
          <PopoverContent aria-label="Хранение идей" align="start" className="text-sm">
            {user ? "Заметки и избранное синхронизируются. Фото и видео доступны в браузере, где вы их добавили." : "Идеи хранятся в этом браузере."}
          </PopoverContent>
        </Popover>
      </div>
      <div className="ideas-search" ref={search} id="idea-search" data-open={searchOpen || Boolean(query)}>
        <ScheduleSearch label="Поиск по идеям" placeholder="Название, заметка или тег" value={query} onChange={setQuery} />
      </div>
      <div className="flex items-center">
        <IconButton variant="ghost" className="md:hidden" icon={Search} aria-controls="idea-search"
          label="Поиск" aria-expanded={searchOpen || Boolean(query)} onClick={() => {
            if (searchOpen || query) { setSearchOpen(false); setQuery(""); }
            else {
              setSearchOpen(true);
              requestAnimationFrame(() => search.current?.querySelector("input")?.focus());
            }
          }} />
        <FilterDialog cloud={Boolean(user)} labels={labels} value={{ ...filters, category: selected }} onChange={setFilters} reset={reset} />
      </div>
    </header>
    <IdeaCapture user={user} expand={expand} onAdded={reset} />
    {children}
    <div className="ideas-toolbar">
      <div className="ideas-tabs" role="group" aria-label="Подборка">
        <button type="button" aria-pressed={!favorites} onClick={() => setFavorites(false)}>
          Все идеи <span className="ideas-number">{ideas.length}</span>
        </button>
        <button type="button" aria-pressed={favorites} onClick={() => setFavorites(true)}>
          <Star size={16} strokeWidth={1.75} aria-hidden />Избранное
          <span className="ideas-number">{displayed.filter(idea => idea.favorite).length}</span>
        </button>
      </div>
      <div className="flex items-center gap-3">
        <label className="ideas-sort">
          <span className="sr-only">Порядок идей</span>
          <select value={sort} onChange={e => setFilters({ ...filters, sort: e.target.value as IdeaSort })}>
            {Object.entries(sorting).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
          <ChevronDown size={15} strokeWidth={1.75} aria-hidden />
        </label>
        <div className="ideas-views" role="group" aria-label="Вид идей">
          <IconButton label="Карточки" variant="ghost" icon={LayoutGrid} size="sm" aria-pressed={!list} onClick={() => setList(false)} />
          <IconButton label="Список" variant="ghost" icon={List} size="sm" aria-pressed={list} onClick={() => setList(true)} />
        </div>
      </div>
    </div>
    {(chips.length > 0 || query) && <div className="ideas-applied">
      {chips.map(({ label, clear }, index) => <Button key={index} variant="outline" size="sm" onClick={clear} aria-label={"Снять фильтр · " + label}>
        {label}<X size={15} strokeWidth={1.75} aria-hidden />
      </Button>)}
      <span role="status">Найдено {visible.length} из {ideas.length}</span>
      <Button size="sm" variant="ghost" onClick={reset}>Сбросить фильтры</Button>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!visible.length && <p className="studio-empty" role="status">
      {!ideas.length ? "Запишите первую идею в строке выше." : favorites && !chips.length && !query
        ? "Отметьте идею звёздочкой, чтобы она появилась здесь." : "Подходящих идей нет. Измените запрос или сбросьте фильтры."}
    </p>}
    <div className="idea-grid" data-list={list}>
      {visible.map(idea => {
        const busy = pending.has(idea.id);
        const note = ideaExcerpt(idea.note);
        const tags = [...tagsIn(idea.note)];
        return <article key={idea.id} className="idea-tile">
          {idea.mediaIds?.length ? <IdeaReferences user={user ?? guestMedia} ids={idea.mediaIds} />
            : list && <div className="idea-placeholder"><FileText size={22} strokeWidth={1.75} aria-hidden /></div>}
          <div className="idea-tile-body">
            <div className="idea-tile-top">
              <div className="idea-meta">
                {tags.map(([key, name]) => <button key={key} type="button" aria-pressed={selected === key}
                  onClick={() => setFilters({ ...filters, category: selected === key ? "" : key })}>{labels.get(key) ?? name}</button>)}
                <time dateTime={idea.createdAt} title={new Date(idea.createdAt).toLocaleDateString("ru-RU", { timeZone: zone ?? "Europe/Moscow" })}>
                  {date.format(new Date(idea.createdAt))}
                </time>
              </div>
              <div className="idea-menu">
                <IconButton icon={Star} label={(idea.favorite ? "Убрать из избранного · " : "В избранное · ") + idea.title}
                  aria-pressed={Boolean(idea.favorite)} variant="ghost" size="sm" className="disabled:opacity-100"
                  aria-busy={busy} disabled={busy} onClick={() => toggle(idea)} />
                <DropdownMenu.Root modal={false}>
                  <DropdownMenu.Trigger asChild>
                    <IconButton icon={Ellipsis} variant="ghost" size="sm" label={"Действия · " + idea.title} disabled={busy} />
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={8} className="ideas-popover">
                      <DropdownMenu.Item onSelect={() => edit(idea)}><Pencil size={16} strokeWidth={1.75} />Редактировать</DropdownMenu.Item>
                      {user && <DropdownMenu.Item onSelect={() => setConverting(idea)}>
                        <Plus size={16} strokeWidth={1.75} />{idea.materials?.length ? "Ещё материал" : "Создать материал"}
                      </DropdownMenu.Item>}
                      <DropdownMenu.Item onSelect={() => remove(idea)} className="text-destructive">
                        <Trash2 size={16} strokeWidth={1.75} />Удалить идею
                      </DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              </div>
            </div>
            <h2><button type="button" aria-haspopup="dialog" disabled={busy} onClick={() => edit(idea)}>{idea.title}</button></h2>
            {note && <p>{note}</p>}
            {(user || idea.materials?.length) ? <footer>
              {user && <Button variant="outline" size="sm" disabled={busy} aria-haspopup="dialog" onClick={() => setConverting(idea)}>
                <Plus size={16} strokeWidth={1.75} aria-hidden />{idea.materials?.length ? "Ещё материал" : "Создать материал"}
              </Button>}
              <RelatedMaterials idea={idea} />
            </footer> : null}
          </div>
        </article>;
      })}
    </div>
    {user && converting && <IdeaMaterialDialog user={user} idea={converting} onClose={() => setConverting(undefined)} />}
  </div>;
}
