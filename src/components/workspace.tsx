"use client";

import {
  Archive, ArrowUpRight, CalendarDays, ChevronDown, CircleHelp, Clapperboard,
  Images, Layers, Lightbulb, LogOut, Pencil, Plus, Settings, Sun, Trash2, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { IdeaDialog } from "@/components/idea-dialog";
import { ImportIdeas } from "@/components/import-ideas";
import { PublicationList } from "@/components/publication-views";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/auth/actions";
import { changeCloudIdea } from "@/app/idea-actions";
import { changeLocalIdea, snapshotIdeas, storageUnavailable, subscribeIdeas } from "@/lib/idea-storage";
import { readIdeas, type Idea } from "@/lib/ideas";
import { sections, type Section } from "@/lib/sections";
import type { StudioItemSummary } from "@/lib/studio";
import type { PublicationEntry } from "@/lib/publications";

const icons: Record<Section, LucideIcon> = {
  today: Sun, schedule: CalendarDays, studio: Clapperboard, ideas: Lightbulb,
  media: Images, archive: Archive, settings: Settings,
};

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow", weekday: "long", day: "numeric", month: "long",
});
const noteDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow", day: "numeric", month: "short",
});

function subscribeDate(onChange: () => void) {
  const timer = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(timer);
}

function Sidebar({ section, signedIn }: { section: Section; signedIn: boolean }) {
  return (
    <aside className="sidebar">
      <Link className="brand" href="/">
        <span className="brand-mark" aria-hidden="true">B</span>
        <span>Balans <span className="brand-media">Media</span></span>
      </Link>
      <nav aria-label="Разделы Balans Media" className="navigation">
        {(Object.keys(sections) as Section[]).map((key) => {
          const Icon = icons[key];
          return (
            <Link key={key} href={sections[key].href} aria-current={section === key ? "page" : undefined}>
              <Icon size={18} />
              {sections[key].label}
            </Link>
          );
        })}
      </nav>
      <div className="sidebar-footer">
        <span className="workspace-avatar" aria-hidden="true">B</span>
        <div><strong>Balans</strong><span>Личное пространство</span></div>
        {signedIn && (
          <form className="sign-out" action={signOut}>
            <Button variant="ghost" type="submit" aria-label="Выйти" title="Выйти"><LogOut size={17} /></Button>
          </form>
        )}
      </div>
    </aside>
  );
}

function IdeaList({ ideas, showStudio = false, edit, remove }: {
  ideas: Idea[]; showStudio?: boolean; edit?: (idea: Idea) => void; remove?: (idea: Idea) => void;
}) {
  return (
    <ul className="idea-list">
      {ideas.map((idea) => (
        <li key={idea.id} className={edit && remove ? "idea-managed-row" : undefined}>
          <details>
            <summary>
              <Lightbulb size={18} />
              <strong>{idea.title}</strong>
              <time dateTime={idea.createdAt}>{noteDateFormatter.format(new Date(idea.createdAt))}</time>
              <ChevronDown size={16} />
            </summary>
            {idea.note ? <p>{idea.note}</p> : <p className="muted">Заметка пуста.</p>}
            {showStudio && (
              <Link className="section-link idea-studio-link" href={`/studio?idea=${idea.id}`}>
                Создать в Studio <ArrowUpRight size={15} />
              </Link>
            )}
          </details>
          {edit && remove && <div className="idea-row-actions">
            <Button variant="ghost" title="Редактировать идею" aria-label={`Редактировать идею «${idea.title}»`} onClick={() => edit(idea)}>
              <Pencil size={17} aria-hidden="true" />
            </Button>
            <Button variant="ghost" className="studio-delete" title="Удалить идею" aria-label={`Удалить идею «${idea.title}»`}
              onClick={() => remove(idea)}><Trash2 size={17} aria-hidden="true" /></Button>
          </div>}
        </li>
      ))}
    </ul>
  );
}

function EmptyRow({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return <div className="empty-row"><span className="empty-icon"><Icon size={20} /></span><p>{children}</p></div>;
}

const upcomingSections = {
  schedule: ["График появится после подключения публикаций.", "Здесь будут недельная и месячная сетки."],
  studio: ["Studio доступна после подключения Supabase.", "Войдите, чтобы создавать материалы и сохранять их в рабочей области."],
  media: ["Подключение папок и файлов находится в разработке.", "Здесь будут исходники, финальные файлы и ссылки."],
  archive: ["Архив появится после подключения публикаций.", "Здесь будут опубликованные материалы и ссылки на них."],
  settings: ["Настройки рабочего пространства находятся в разработке.", "Здесь можно будет настроить площадки и расписание."],
};

type CloudWorkspace = { userId: string; ideas: Idea[]; failed: boolean; knownIdeaIds?: string[] };

export function Workspace({ section, cloud, children, pageTitle, pageSubtitle, wide, pageAction, drafts, releases }: {
  section: Section;
  cloud?: CloudWorkspace;
  children?: ReactNode;
  pageTitle?: string;
  pageSubtitle?: string;
  wide?: boolean;
  pageAction?: ReactNode;
  drafts?: StudioItemSummary[] | null;
  releases?: { today: PublicationEntry[]; upcoming: PublicationEntry[]; reserve: number } | null;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const removingNow = useRef(false);
  const [editing, setEditing] = useState<Idea>();
  const [removing, setRemoving] = useState<Idea>();
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const announcement = useRef<HTMLParagraphElement>(null);
  const rawIdeas = useSyncExternalStore(subscribeIdeas, snapshotIdeas, () => undefined);
  const today = useSyncExternalStore(subscribeDate, () => dateFormatter.format(new Date()), () => "");
  let localIdeas: Idea[] = [];
  let localFailed = rawIdeas === storageUnavailable;
  if (typeof rawIdeas === "string") {
    try {
      localIdeas = readIdeas(rawIdeas);
    } catch {
      localFailed = true;
    }
  }

  function openIdea(idea?: Idea) {
    setEditing(idea);
    if (announcement.current) announcement.current.textContent = "";
    dialogRef.current?.showModal();
  }

  function askToRemove(idea: Idea) {
    setRemoving(idea);
    setRemoveError("");
    if (announcement.current) announcement.current.textContent = "";
    removeDialog.current?.showModal();
  }

  async function confirmRemove() {
    if (!removing || removingNow.current) return;
    removingNow.current = true;
    setRemoveBusy(true);
    setRemoveError("");
    try {
      if (cloud) {
        const result = await changeCloudIdea(cloud.userId, {
          kind: "delete", confirmed: true, id: removing.id, revision: removing.revision,
        });
        if (result.error) { setRemoveError(result.error); return; }
        router.refresh();
      } else {
        await changeLocalIdea(removing, null);
      }
      removeDialog.current?.close();
      heading.current?.focus();
      if (announcement.current) announcement.current.textContent = "Идея удалена.";
    } catch (error) {
      setRemoveError(error instanceof Error && error.message.startsWith("Идея изменилась")
        ? error.message : "Не удалось удалить идею. Попробуйте ещё раз.");
    } finally {
      removingNow.current = false;
      setRemoveBusy(false);
    }
  }

  const canAddIdea = section === "today" || section === "ideas";
  const ideas = cloud?.ideas ?? localIdeas;
  const failed = cloud?.failed ?? localFailed;
  const cloudIds = cloud && section === "ideas" ? new Set(cloud.knownIdeaIds ?? cloud.ideas.map((idea) => idea.id)) : null;

  return (
    <div className="workspace">
      <a className="skip-link" href="#main">К содержанию</a>
      <Sidebar section={section} signedIn={Boolean(cloud)} />
      <div className="workspace-body">
        <header className="workspace-bar">
          <div><span>Рабочее пространство</span><span className="crumb-divider" aria-hidden="true">/</span><span>{sections[section].label}</span></div>
        </header>
        <main id="main" className={wide ? "main-content main-content-wide" : "main-content"} tabIndex={-1}>
          <div className="page-heading">
            <div>
              {section === "today" && <p className="date-line">{today}</p>}
              <h1 ref={heading} tabIndex={-1}>{pageTitle ?? sections[section].label}</h1>
              {pageSubtitle && <p className="mt-1 text-sm text-muted-foreground">{pageSubtitle}</p>}
            </div>
            {canAddIdea && <Button onClick={() => openIdea()}><Plus size={18} />Новая идея</Button>}
            {pageAction}
          </div>
          {section === "today" && (
            <div className="today-grid">
              <div className="today-flow">
                <section className="work-section" aria-labelledby="to-publish">
                  <div className="section-heading">
                    <h2 id="to-publish">Опубликовать</h2>
                    <Link className="section-link" href="/schedule">График <ArrowUpRight size={15} /></Link>
                  </div>
                  {releases === null ? <EmptyRow icon={CircleHelp}>Не удалось загрузить публикации.</EmptyRow>
                    : releases?.today.length ? <PublicationList entries={releases.today} />
                      : <EmptyRow icon={CalendarDays}>На сегодня публикаций нет.</EmptyRow>}
                </section>
                <section className="work-section" aria-labelledby="to-prepare">
                  <div className="section-heading">
                    <h2 id="to-prepare">Подготовить</h2>
                    <Link className="section-link" href="/studio">Studio <ArrowUpRight size={15} /></Link>
                  </div>
                  {drafts === null ? <EmptyRow icon={CircleHelp}>Не удалось загрузить черновики Studio.</EmptyRow>
                    : drafts?.length ? (
                      <ul className="studio-list">
                        {drafts.map((draft) => <li key={draft.id}><Link href={`/studio/${draft.id}`}>
                          <Clapperboard size={18} /><strong>{draft.title}</strong><ArrowUpRight size={16} />
                        </Link></li>)}
                      </ul>
                    ) : <EmptyRow icon={Clapperboard}>Незавершённых материалов пока нет.</EmptyRow>}
                </section>
                <section className="work-section" aria-labelledby="recent-ideas">
                  <div className="section-heading">
                    <h2 id="recent-ideas">Последние идеи</h2>
                    <Link className="section-link" href="/ideas">Все идеи <ArrowUpRight size={15} /></Link>
                  </div>
                  {failed
                    ? <EmptyRow icon={CircleHelp}>Не удалось прочитать сохранённые идеи.</EmptyRow>
                    : ideas.length
                      ? <IdeaList ideas={ideas.slice(0, 3)} />
                      : <EmptyRow icon={Lightbulb}>Здесь появятся ваши заметки.</EmptyRow>}
                </section>
              </div>
              <div className="today-side">
                <section className="reserve" aria-labelledby="reserve-heading">
                  <div className="reserve-heading">
                    <h2 id="reserve-heading">Запас контента</h2><Layers size={20} />
                  </div>
                  <p className="reserve-number">{releases === null ? "—" : releases?.reserve ?? 0}</p>
                  <p className="muted">{releases === null ? "Резерв недоступен." : "Выпусков в резерве"}</p>
                </section>
                <section className="work-section" aria-labelledby="up-next">
                  <div className="section-heading"><h2 id="up-next">Ближайшие публикации</h2></div>
                  {releases?.upcoming.length ? <PublicationList entries={releases.upcoming} date />
                    : <p className="up-next-empty">{releases === null ? "График недоступен." : "Будущих публикаций в графике пока нет."}</p>}
                </section>
              </div>
            </div>
          )}
          {section === "ideas" && (
            <section className="work-section" aria-label="Сохранённые идеи">
              <p className="local-notice">{cloud ? "Идеи доступны на устройствах, где вы вошли в этот аккаунт." : "Идеи хранятся в этом браузере."}</p>
              {cloud && cloudIds && !failed && (
                <ImportIdeas userId={cloud.userId} candidates={localIdeas.filter((idea) => !cloudIds.has(idea.id))} />
              )}
              {cloud && localFailed && <p className="form-error" role="status">Не удалось прочитать локальные идеи для импорта.</p>}
              {failed
                ? <EmptyRow icon={CircleHelp}>Не удалось прочитать сохранённые идеи.</EmptyRow>
                : ideas.length
                  ? <IdeaList ideas={ideas} showStudio={Boolean(cloud)} edit={openIdea} remove={askToRemove} />
                  : <EmptyRow icon={Lightbulb}>Добавьте первую идею, чтобы вернуться к ней позже.</EmptyRow>}
            </section>
          )}
          {children}
          {section !== "today" && section !== "ideas" && !children && (
            <section className="work-section future-section" aria-label="Состояние раздела">
              <EmptyRow icon={icons[section]}>{upcomingSections[section][0]}</EmptyRow>
              <p className="muted">{upcomingSections[section][1]}</p>
            </section>
          )}
          <p className="sr-only" ref={announcement} role="status" />
          {canAddIdea && (
            <IdeaDialog dialogRef={dialogRef} cloudUserId={cloud?.userId} editing={editing} onClose={() => setEditing(undefined)} onSaved={() => {
              if (cloud) router.refresh();
              if (announcement.current) announcement.current.textContent = "Идея сохранена.";
            }} />
          )}
          {section === "ideas" && <dialog ref={removeDialog} className="idea-dialog removal-dialog"
            aria-labelledby="idea-remove-title" aria-describedby="idea-remove-description"
            onCancel={(event) => { if (removingNow.current) event.preventDefault(); }} onClose={() => setRemoving(undefined)}>
            <div className="dialog-heading"><h2 id="idea-remove-title">Удалить идею?</h2></div>
            <p id="idea-remove-description">
              Заметка «{removing?.title}» будет удалена. Созданные из неё материалы и пакеты останутся в Studio.
            </p>
            {removeError && <p className="form-error" role="alert">{removeError}</p>}
            <div className="form-actions">
              <Button variant="ghost" disabled={removeBusy} onClick={() => removeDialog.current?.close()}>Отмена</Button>
              <Button variant="outline" className="border-destructive text-destructive" disabled={removeBusy || !removing}
                onClick={confirmRemove}>{removeBusy ? "Удаляем…" : "Удалить идею"}</Button>
            </div>
          </dialog>}
        </main>
      </div>
    </div>
  );
}
