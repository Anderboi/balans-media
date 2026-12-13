"use client";

import Link from "next/link";
import { ArrowUpRight, Images, Pencil, Star, Trash2 } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { changeCloudIdea } from "@/app/idea-actions";
import { filterIdeas, guestMedia, ideaCategories, tagsIn } from "@/lib/idea-board";
import { changeLocalIdea } from "@/lib/idea-storage";
import type { Idea } from "@/lib/ideas";
import { IdeaReferences } from "./idea-references";
import { ScheduleSearch } from "./schedule/schedule-search";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";

const noChanges: ReadonlyMap<string, boolean> = new Map();

export function IdeaBoard({ ideas, categories, user, zone, edit, remove }: {
  ideas: Idea[]; categories?: string[]; user?: string; zone?: string; edit: (idea: Idea) => void; remove: (idea: Idea) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [visual, setVisual] = useState(false);
  const [pending, markFavorite] = useOptimistic(noChanges, (current, change: { id: string; favorite: boolean }) =>
    new Map(current).set(change.id, change.favorite));
  const [error, setError] = useState("");
  const labels = new Map(ideaCategories(ideas, categories ?? []));
  const selected = category === "none" || labels.has(category) ? category : "";
  // Apply the requested value before filtering, including while server props refresh.
  const displayed = pending.size ? ideas.map((idea) => pending.has(idea.id)
    ? { ...idea, favorite: pending.get(idea.id) } : idea) : ideas;
  const visible = filterIdeas(displayed, query, selected, favorites, visual);
  const date = new Intl.DateTimeFormat("ru-RU", { timeZone: zone ?? "Europe/Moscow", day: "numeric", month: "short", year: "numeric" });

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

  return <div className="idea-board">
    <div className="idea-tools">
      <ScheduleSearch label="Поиск по идеям" placeholder="Название, заметка или тег" value={query} onChange={setQuery} />
      <select aria-label="Категория" value={selected} onChange={(e) => setCategory(e.target.value)}>
        <option value="">Все категории</option>
        <option value="none">Без категории</option>
        {[...labels].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      <Button variant="outline" aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>
        <Star size={16} fill={favorites ? "currentColor" : "none"} />Избранное</Button>
      <Button variant="outline" aria-pressed={visual} onClick={() => setVisual(!visual)}>
        <Images size={16} />С референсами</Button>
    </div>
    <div className="idea-count">
      <span role="status">Найдено {visible.length} из {ideas.length}</span>
      {(query || selected || favorites || visual) && <button type="button" onClick={() => {
        setQuery(""); setCategory(""); setFavorites(false); setVisual(false);
      }}>Сбросить фильтры</button>}
      {user && <Link href="/settings?tab=ideas">Настроить категории</Link>}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!visible.length && <p className="studio-empty">Подходящих идей нет. Измените запрос или сбросьте фильтры.</p>}
    <div className="idea-grid">
      {visible.map((idea) => <article key={idea.id} className="idea-tile">
        {idea.mediaIds?.length ? <IdeaReferences user={user ?? guestMedia} ids={idea.mediaIds} /> : null}
        <div className="idea-tile-body">
          <div className="idea-tile-top">
            <time dateTime={idea.createdAt}>{date.format(new Date(idea.createdAt))}</time>
            <IconButton icon={Star} label={(idea.favorite ? "Убрать из избранного · " : "В избранное · ") + idea.title}
              aria-pressed={Boolean(idea.favorite)} variant="ghost" className="disabled:opacity-100"
              aria-busy={pending.has(idea.id)} disabled={pending.has(idea.id)} onClick={() => toggle(idea)} />
          </div>
          <h2><button type="button" disabled={pending.has(idea.id)} onClick={() => edit(idea)}>{idea.title}</button></h2>
          {idea.note && <p className="line-clamp-4 whitespace-pre-wrap">{idea.note}</p>}
          <div className="idea-tags">
            {[...tagsIn(idea.note)].map(([key, name]) => <button key={key} type="button" aria-pressed={selected === key}
              onClick={() => setCategory(selected === key ? "" : key)}>{labels.get(key) ?? name}</button>)}
          </div>
          <footer>
            {user && <Link href={"/studio?idea=" + idea.id}>Создать в Studio <ArrowUpRight size={15} /></Link>}
            <IconButton icon={Pencil} variant="ghost" label={"Редактировать идею «" + idea.title + "»"} disabled={pending.has(idea.id)} onClick={() => edit(idea)} />
            <IconButton icon={Trash2} variant="destructive" label={"Удалить идею «" + idea.title + "»"} disabled={pending.has(idea.id)} onClick={() => remove(idea)} />
          </footer>
        </div>
      </article>)}
    </div>
  </div>;
}
