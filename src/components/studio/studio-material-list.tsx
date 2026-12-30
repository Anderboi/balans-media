import {
  Archive, ArrowUpRight, CalendarCheck2, CalendarDays, CalendarPlus, CheckCheck, ChevronDown,
  ChevronsUpDown, CircleCheck, Clapperboard, FileText, GalleryHorizontalEnd, Layers3, LayoutGrid,
  List, Pencil, RotateCcw, Search, SlidersHorizontal, SquarePen, Trash2, X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { StatusLabel } from "@/components/ui/status-label";
import { MaterialCover } from "@/components/schedule/schedule-cover";
import { ScheduleActionMenu, type ScheduleMenuAction } from "@/components/schedule/schedule-action-menu";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { dateInZone, displayDate, shiftDate } from "@/lib/publications";
import { offered } from "@/lib/workspace-settings";
import { formats, type Platform } from "@/lib/studio";
import { defaultFilters, libraryResults, libraryStatus, type LibraryFilters, type LibraryItem } from "@/lib/studio-library";
import { StudioSlotDialog } from "./studio-slot-dialog";
import { MaterialEditDialog } from "./material-edit-dialog";

const tabs = { all: "Все", draft: "Черновики", ready: "Готовые", published: "Опубликованные" };
const plans = { all: "Все выпуски", scheduled: "В графике", deferred: "Отложено на площадке", undated: "Готовые без даты", reserve: "В резерве", partial: "Вышли частично" };
const orders = { recent: "Сначала новые", oldest: "Сначала старые", title: "По названию" };
const icons = { video: Clapperboard, post: SquarePen, article: FileText, carousel: GalleryHorizontalEnd };
const dateText = (day: string) => displayDate(day, { day: "numeric", month: "short", year: "numeric" });
export type MaterialTab = keyof typeof tabs;
type Panel = { kind: "rename" | "package" | "history" | "plan"; item: LibraryItem };
type Props = {
  userId: string;
  platforms: Platform[];
  items: LibraryItem[];
  zone: string;
  timeZone: string;
  today: string;
  packageNames: Map<string, string>;
  disabled: boolean;
  onRemove: (item: LibraryItem) => void;
  videosOnly: boolean;
  search: string;
  finding: boolean;
  setSearch: (value: string) => void;
  selected: MaterialTab;
  setSelected: (tab: MaterialTab) => void;
  filters: LibraryFilters;
  onFilters: (filters: LibraryFilters) => void;
};

function ReleaseSummary({ item, zone, today }: { item: LibraryItem; zone: string; today: string }) {
  const slot = item.schedule[0];
  const deferred = item.schedule.flatMap(row => row.deferred ?? []);
  const published = libraryStatus(item) === "published";
  const date = published ? item.lastPublished : slot?.date;
  const reserve = item.history.filter(row => row.status === "reserve").map(row => row.label);
  const labels = published ? item.history.map(row => row.label) : slot?.platforms ?? reserve;
  const Icon = published ? CalendarCheck2 : slot ? CalendarDays : Archive;
  return <div className="materials-when">
    <div className="materials-date">
      {(date || item.reserved) && <Icon size={16} aria-hidden="true" />}
      {date ? <time dateTime={slot?.time ? date + "T" + slot.time : date}>
        {date.slice(0, 4) === today.slice(0, 4) ? displayDate(date, { day: "numeric", month: "short" }) : dateText(date)}{slot?.time && ", " + slot.time + " " + zone}
      </time> : <span className="text-muted-foreground">{item.reserved ? "В резерве" : "Без даты"}</span>}
    </div>
    {labels.length > 0 && <small>{[...new Set(labels)].join(" · ")}
      {item.schedule.length > 1 && " · ещё " + (item.schedule.length - 1)}
    </small>}
    {deferred.length > 0 && <small className="materials-partial">Отложено · {deferred.join(" · ")}</small>}
    {item.published > 0 && !published && <small className="materials-partial">Опубликовано {item.published} из {item.total}</small>}
  </div>;
}

function History({ item, zone, close }: { item: LibraryItem; zone: string; close: () => void }) {
  return <SchedulePlanningDialog id="materials-history" title="Выпуски" description={item.title} onClose={close}
    footer={<Link className={buttonVariants({ variant: "outline" })} href={"/studio/" + item.id}>Открыть материал</Link>}>
    <ul className="divide-y divide-border">
      {item.schedule.map(({ date, time, platforms, deferred }) => <li className="py-3" key={date + time}>
        <StatusLabel group="publication" status="scheduled" /> {dateText(date)} {time && time + " " + zone}
        <p className="mt-1">{platforms.join(" · ")}</p>
        {deferred && <p>Отложено · {deferred.join(" · ")}</p>}
      </li>)}
      {item.history.map((row, index) => <li className="py-3" key={index}>
        <StatusLabel group="publication" status={row.status} /> {row.date && dateText(row.date)}
        <p className="mt-1">{row.label}</p>
      </li>)}
    </ul>
  </SchedulePlanningDialog>;
}

function Filters({ filters, videosOnly, packageNames, onFilters, close, sortOnly }:
  Pick<Props, "filters" | "videosOnly" | "packageNames" | "onFilters"> & { close: () => void; sortOnly: boolean }) {
  const [value, setValue] = useState(filters);
  return <SchedulePlanningDialog id="materials-filters" title={sortOnly ? "Сортировка" : "Фильтры"} onClose={close}>
    <form className="idea-form" onSubmit={event => { event.preventDefault(); onFilters(value); }}>
      {!sortOnly && <>
        {!videosOnly && <>
          <label htmlFor="filter-format">Формат</label>
          <select id="filter-format" value={value.format} onChange={e => setValue({ ...value, format: e.target.value })}>
            <option value="">Все форматы</option>
            {Object.entries(formats).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </>}
        <label htmlFor="filter-plan">Публикация</label>
        <select id="filter-plan" value={value.plan} onChange={e => setValue({ ...value, plan: e.target.value as LibraryFilters["plan"] })}>
          {Object.entries(plans).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        <label htmlFor="filter-package">Пакет</label>
        <select id="filter-package" value={value.packageId} onChange={e => setValue({ ...value, packageId: e.target.value })}>
          <option value="">Все пакеты</option>
          {Array.from(packageNames, ([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </>}
      <label htmlFor="filter-order">Порядок материалов</label>
      <select id="filter-order" value={value.order} onChange={e => setValue({ ...value, order: e.target.value as LibraryFilters["order"] })}>
        {Object.entries(orders).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      <div className="form-actions">
        <Button variant="ghost" onClick={() => sortOnly ? close() : onFilters(defaultFilters)}>{sortOnly ? "Отмена" : "Сбросить"}</Button>
        <Button type="submit">Показать</Button>
      </div>
    </form>
  </SchedulePlanningDialog>;
}

export function StudioMaterialList(props: Props) {
  const { items, packageNames, disabled, onRemove, zone, timeZone, today, userId, platforms,
    videosOnly, search, setSearch, filters, onFilters, finding } = props;
  const { selected, setSelected } = props;
  const [grid, setGrid] = useState(false);
  const [filterDialog, setFilterDialog] = useState<"all" | "sort">();
  const [panel, setPanel] = useState<Panel>();
  const [message, setMessage] = useState("");
  const feedback = useRef<HTMLParagraphElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (finding) input.current?.focus(); }, [finding]);
  useEffect(() => { if (message) feedback.current?.focus(); }, [message]);

  const groups = useMemo(() => libraryResults(items, search, filters), [items, search, filters]);
  const visible = groups[selected];
  function apply(next: LibraryFilters) {
    if (next.packageId !== filters.packageId || next.plan !== filters.plan) setSelected("all");
    onFilters(next);
    setFilterDialog(undefined);
    setMessage("");
  }
  function reset() {
    apply(defaultFilters);
    setSelected("all");
    setSearch("");
  }
  function open(kind: Panel["kind"], item: LibraryItem) {
    setMessage("");
    setPanel({ kind, item });
  }
  const close = () => setPanel(undefined);
  function chip(key: keyof LibraryFilters, text: string) {
    return <Button size="sm" variant="secondary" aria-label={"Снять фильтр «" + text + "»"}
      onClick={() => apply({ ...filters, [key]: defaultFilters[key] })}>{text}<X size={14} /></Button>;
  }
  function row(item: LibraryItem) {
    const state = libraryStatus(item);
    const Icon = icons[item.format];
    const StatusIcon = state === "ready" ? CircleCheck : state === "draft" ? Pencil : CheckCheck;
    const href = "/studio/" + item.id;
    const canPlan = state === "ready" && (item.reserved || platforms.some(p =>
      offered(p, item.format) && !item.usedPlatforms.includes(p.key)));
    const mainPlan = canPlan && !item.schedule.length;
    const changed = item.updated_at && dateInZone(timeZone, new Date(item.updated_at));
    const pack = packageNames.get(item.package_id ?? "");
    const actions: ScheduleMenuAction[] = [{ label: "Открыть материал", icon: FileText, href }];
    if (item.total) actions.push({ label: "Выпуски", icon: CalendarDays, opensDialog: true, onSelect: () => open("history", item) });
    if (canPlan) actions.push({ label: mainPlan ? "В график" : "Добавить площадку", icon: CalendarPlus,
      opensDialog: true, disabled, onSelect: () => open("plan", item) });
    actions.push({ label: "Переименовать", icon: Pencil, opensDialog: true, disabled, onSelect: () => open("rename", item) });
    if (packageNames.size || item.package_id) actions.push({
      label: item.package_id ? "Изменить пакет" : "Добавить в пакет", icon: Layers3,
      opensDialog: true, disabled, onSelect: () => open("package", item),
    });
    actions.push({ label: "Удалить материал", icon: Trash2, destructive: true, opensDialog: true, disabled,
      onSelect: () => onRemove(item) });

    return <li key={item.id} className="materials-entry" data-plan={mainPlan || undefined}>
      <div className="materials-cover">
        <MaterialCover item={item.id} video={item.format === "video"}><Icon size={24} strokeWidth={1.75} /></MaterialCover>
      </div>
      <div className="materials-copy">
        <h2><Link href={href}>{item.title}</Link></h2>
        <div className="materials-meta"><Icon aria-hidden="true" size={16} />{formats[item.format]}
          {changed && <time dateTime={item.updated_at} title={"Изменено " + dateText(changed)}>
            · {changed === today ? "Сегодня" : changed === shiftDate(today, -1) ? "Вчера" : displayDate(changed, { day: "numeric", month: "short" })}
          </time>}
          {item.reserved && <span className="materials-mobile-reserve">· В резерве</span>}
        </div>
        {pack && <small className="materials-pack">{pack}</small>}
      </div>
      <span className={"materials-status materials-" + state}>
        <StatusIcon size={14} aria-hidden="true" />
        {state === "published" ? <StatusLabel group="publication" status="published" />
          : <StatusLabel group="readiness" status={state} />}
      </span>
      <ReleaseSummary item={item} zone={zone} today={today} />
      <div className="materials-actions">
        {mainPlan ? <Button size="sm" variant="outline" disabled={disabled} aria-haspopup="dialog"
          aria-label={"Назначить в график «" + item.title + "»"} onClick={() => open("plan", item)}>
          <CalendarPlus size={16} />В график
        </Button> : state === "draft" || !item.total ?
          <Link className={buttonVariants({ size: "sm", variant: "ghost" })} href={href}>
            {state === "draft" ? "Продолжить" : "Открыть"}<ArrowUpRight size={16} />
          </Link> :
          <Button size="sm" variant="ghost" aria-haspopup="dialog" onClick={() => open("history", item)}>
            {item.schedule.length ? "В графике" : "Выпуски"}<ArrowUpRight size={16} />
          </Button>}
        <div className="materials-menu"><ScheduleActionMenu label={"Действия материала «" + item.title + "»"} actions={actions} /></div>
      </div>
    </li>;
  }

  return <>
    <div className="materials-toolbar">
      <div role="group" aria-label="Статус материала" className="materials-tabs">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key => <button key={key} type="button"
          aria-label={tabs[key] + " · " + groups[key].length} aria-pressed={selected === key}
          onClick={() => { setSelected(key); setMessage(""); }}>
          {key === "published" ? <><span className="max-md:hidden">{tabs[key]}</span><span className="md:hidden">Вышли</span></> : tabs[key]}
          <span className="materials-count">{groups[key].length}</span>
        </button>)}
      </div>
      <div className="materials-tools">
        <label className="materials-search" data-show={finding || Boolean(search)}>
          <Search size={18} /><input ref={input} type="search" placeholder="Поиск по названию" aria-label="Поиск по названию"
            value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        <Button className="materials-filter" variant="outline" aria-haspopup="dialog" aria-label="Фильтры"
          onClick={() => setFilterDialog("all")}><SlidersHorizontal size={18} /><span>Фильтры</span></Button>
        <Button variant="ghost" className="materials-sort" aria-haspopup="dialog" onClick={() => setFilterDialog("sort")}>
          {orders[filters.order]}<ChevronDown size={14} /></Button>
        <div className="materials-switch" role="group" aria-label="Вид материалов">
          <IconButton icon={List} variant="ghost" label="Список" aria-pressed={!grid} onClick={() => setGrid(false)} />
          <IconButton icon={LayoutGrid} variant="ghost" label="Карточки" aria-pressed={grid} onClick={() => setGrid(true)} />
        </div>
      </div>
    </div>
    <div className="materials-chips">
      {filters.format && chip("format", formats[filters.format as keyof typeof formats])}
      {filters.plan !== "all" && chip("plan", plans[filters.plan])}
      {filters.packageId && chip("packageId", packageNames.get(filters.packageId) ?? "Пакет")}
      {filters.order !== "recent" && chip("order", orders[filters.order])}
    </div>
    {message && <p ref={feedback} tabIndex={-1} role="status" className="mb-2 break-words text-sm text-success">{message}</p>}
    <p className="sr-only" role="status">Найдено материалов · {visible.length}</p>
    {visible.length ? <div className={grid ? "materials-grid" : "materials-list"}>
      {!grid && <div className="materials-columns">
        <button type="button" aria-label={"Сортировка · " + orders[filters.order]} aria-haspopup="dialog"
          onClick={() => setFilterDialog("sort")}>Материал <ChevronsUpDown size={15} /></button>
        <span>Статус</span><span>Публикация</span>
      </div>}
      <ul>{visible.map(row)}</ul>
    </div> : <div className="materials-empty">
      <Search size={28} aria-hidden="true" />
      <h2>{items.length ? "Ничего не найдено" : videosOnly ? "Видеороликов пока нет" : "Материалов пока нет"}</h2>
      {items.length ? <Button variant="outline" onClick={reset}><RotateCcw size={16} />Показать все</Button>
        : <p>Создайте {videosOnly ? "видео" : "материал"} или импортируйте готовый.</p>}
    </div>}
    {filterDialog && <Filters {...props} sortOnly={filterDialog === "sort"} onFilters={apply} close={() => setFilterDialog(undefined)} />}
    {panel?.kind === "plan" && <StudioSlotDialog userId={userId} item={panel.item} zone={zone} platforms={platforms}
      onClose={close} onSaved={(when) => {
        setMessage("«" + panel.item.title + "» в графике · " + when);
        close();
      }} />}
    {panel?.kind === "history" && <History item={panel.item} zone={zone} close={close} />}
    {panel && (panel.kind === "rename" || panel.kind === "package") && <MaterialEditDialog
      item={panel.item} userId={userId} packageNames={packageNames} kind={panel.kind} onClose={close}
      onSaved={text => { setMessage(text); close(); }} />}
  </>;
}
