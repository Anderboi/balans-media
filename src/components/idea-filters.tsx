import Link from "next/link";
import { Settings2, SlidersHorizontal, X } from "lucide-react";
import { useRef, type FormEvent } from "react";
import type { IdeaSort, IdeaStage } from "@/lib/idea-board";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";

export type IdeaFilters = {
  category: string;
  visual: boolean;
  stage: IdeaStage;
  sort: IdeaSort;
};

export const initialFilters: IdeaFilters = { category: "", stage: "all", visual: false, sort: "newest" };
export const sorting = { newest: "Сначала новые", oldest: "Сначала старые", title: "По названию" };

export function FilterDialog({ value, labels, cloud, onChange, reset }: {
  value: IdeaFilters;
  labels: Map<string, string>;
  cloud: boolean;
  onChange: (filters: IdeaFilters) => void;
  reset: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const count = Number(Boolean(value.category)) + Number(value.stage !== "all") + Number(value.visual);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onChange({
      category: String(data.get("category") ?? ""),
      stage: (data.get("stage") ?? "all") as IdeaStage,
      sort: data.get("sort") as IdeaSort,
      visual: data.has("visual"),
    });
    dialog.current?.close();
  }

  return <>
    <Button variant="outline" className="ideas-filters" aria-haspopup="dialog"
      aria-label={count ? `Фильтры · ${count}` : "Фильтры"} onClick={() => {
        dialog.current?.querySelector("form")?.reset();
        dialog.current?.showModal();
      }}>
      <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden />
      <span className="hidden md:inline">Фильтры</span>{count > 0 && <span className="ideas-number">{count}</span>}
    </Button>
    <dialog ref={dialog} aria-labelledby="ideas-filter-title" className="idea-dialog ideas-filter-dialog">
      <div className="dialog-heading">
        <h2 id="ideas-filter-title">Фильтры</h2>
        <IconButton label="Закрыть" icon={X} variant="ghost" onClick={() => dialog.current?.close()} />
      </div>
      <form className="idea-form" onSubmit={apply} key={JSON.stringify(value)}>
        <label htmlFor="ideas-category">Категория</label>
        <select id="ideas-category" name="category" defaultValue={value.category}>
          <option value="">Все категории</option>
          <option value="none">Без категории</option>
          {[...labels].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        {cloud && <>
          <label htmlFor="ideas-stage">Связь с материалом</label>
          <select id="ideas-stage" name="stage" defaultValue={value.stage}>
            <option value="all">Все идеи</option>
            <option value="unlinked">Без материала</option>
            <option value="linked">С материалами</option>
          </select>
        </>}
        <label htmlFor="ideas-sort">Сортировка</label>
        <select id="ideas-sort" name="sort" defaultValue={value.sort}>
          {Object.entries(sorting).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        <label className="ideas-visual"><input type="checkbox" name="visual" defaultChecked={value.visual} />С референсами</label>
        {cloud && <Link className="section-link" href="/settings?tab=ideas">
          <Settings2 size={18} strokeWidth={1.75} aria-hidden />Настроить категории
        </Link>}
        <div className="form-actions flex-wrap">
          <Button variant="ghost" onClick={() => { reset(); dialog.current?.close(); }}>Сбросить</Button>
          <Button type="submit">Показать идеи</Button>
        </div>
      </form>
    </dialog>
  </>;
}
