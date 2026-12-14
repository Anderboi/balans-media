"use client";

import {
  Archive, ArrowUpRight, CalendarDays, ChevronDown, ChevronUp, CircleHelp, Clapperboard,
  Images, Lightbulb, LogOut, Plus, Settings, Sun, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { IdeaBoard } from "@/components/idea-board";
import { IdeaDialog } from "@/components/idea-dialog";
import { ImportIdeas } from "@/components/import-ideas";
import { TodayDesk } from "@/components/today-desk";
import { Button } from "@/components/ui/button";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { signOut } from "@/app/auth/actions";
import { changeCloudIdea } from "@/app/idea-actions";
import { changeLocalIdea, snapshotIdeas, storageUnavailable, subscribeIdeas } from "@/lib/idea-storage";
import { readIdeas, type Idea } from "@/lib/ideas";
import { sections, type Section } from "@/lib/sections";
import type { StudioItemSummary } from "@/lib/studio";
import type { TodayData } from "@/lib/today";
import { dateInZone, displayDate } from "@/lib/publications";

const icons: Record<Section, LucideIcon> = {
  today: Sun, schedule: CalendarDays, studio: Clapperboard, ideas: Lightbulb,
  media: Images, archive: Archive, settings: Settings,
};

const dateFormatter = (timeZone: string) => new Intl.DateTimeFormat("ru-RU", {
  timeZone, weekday: "long", day: "numeric", month: "long",
});
const noteDateFormatter = (timeZone: string) => new Intl.DateTimeFormat("ru-RU", {
  timeZone, day: "numeric", month: "short",
});

function subscribeDate(onChange: () => void) {
  const timer = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(timer);
}

function Sidebar({ section, signedIn }: { section: Section; signedIn: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const Chevron = expanded ? ChevronUp : ChevronDown;

  useEffect(() => {
    const mobile = window.matchMedia("(width < 768px)");
    const collapse = () => setExpanded(false);
    mobile.addEventListener("change", collapse);
    return () => mobile.removeEventListener("change", collapse);
  }, []);

  function closeMenu() {
    if (!expanded) return;
    setExpanded(false);
    toggle.current?.focus();
  }

  return (
    <aside className="sidebar" onKeyDown={(event) => {
      if (event.key === "Escape") closeMenu();
    }}>
      <div className="brand-row">
        <Link className="brand" href="/" onNavigate={closeMenu}>
          <span className="brand-mark" aria-hidden="true">B</span>
          <span>Balans <span className="brand-media">Media</span></span>
        </Link>
        <Button ref={toggle} className="sidebar-toggle" variant="ghost" aria-expanded={expanded}
          aria-controls="workspace-menu" onClick={() => setExpanded(!expanded)}>
          Меню <Chevron aria-hidden="true" size={16} strokeWidth={1.75} />
        </Button>
      </div>
      <div id="workspace-menu" className="sidebar-panel">
        <ThemeSwitcher showLabels />
        <nav aria-label="Разделы Balans Media" className="navigation">
          {(Object.keys(sections) as Section[]).map((key) => {
            const Icon = icons[key];
            return (
              <Link key={key} href={sections[key].href} onNavigate={closeMenu}
                aria-current={section === key ? "page" : undefined}>
                <Icon aria-hidden="true" size={20} strokeWidth={1.75} />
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
              <Button variant="ghost" type="submit">
                <LogOut aria-hidden="true" size={20} strokeWidth={1.75} /> Выйти
              </Button>
            </form>
          )}
        </div>
      </div>
    </aside>
  );
}

function IdeaList({ ideas, zone = "Europe/Moscow" }: { ideas: Idea[]; zone?: string }) {
  return (
    <ul className="idea-list">
      {ideas.map((idea) => (
        <li key={idea.id}>
          <details>
            <summary>
              <Lightbulb size={18} />
              <strong>{idea.title}</strong>
              <time dateTime={idea.createdAt}>{noteDateFormatter(zone).format(new Date(idea.createdAt))}</time>
              <ChevronDown size={16} />
            </summary>
            {idea.note ? <p>{idea.note}</p> : <p className="muted">Заметка пуста.</p>}
          </details>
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
  media: ["Медиатека доступна после входа.", "Войдите в рабочую область для доступа к локальным файлам."],
  archive: ["Архив появится после подключения публикаций.", "Здесь будут опубликованные материалы и ссылки на них."],
  settings: ["Настройки доступны после входа.", "Войдите в рабочую область, чтобы настроить Studio и график."],
};

type CloudWorkspace = { settings?: import("@/lib/workspace-settings").Preferences; userId: string; ideas: Idea[]; failed: boolean; knownIdeaIds?: string[] };

export function Workspace({ section, cloud, children, pageTitle, pageSubtitle, wide, pageAction, drafts, releases }: {
  section: Section;
  cloud?: CloudWorkspace;
  children?: ReactNode;
  pageTitle?: string;
  pageSubtitle?: string;
  wide?: boolean;
  pageAction?: ReactNode;
  drafts?: StudioItemSummary[] | null;
  releases?: TodayData | null;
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
  const today = useSyncExternalStore(subscribeDate, () => dateFormatter(cloud?.settings?.zone ?? "Europe/Moscow").format(new Date()), () => "");
  useEffect(() => {
    if (!releases) return;
    const checkDate = () => {
      if (!document.hidden && dateInZone(releases.timeZone) !== releases.date) router.refresh();
    };
    const timer = window.setInterval(checkDate, 60_000);
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, [releases, router]);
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
              {section === "today" && <p className="date-line">{releases ? displayDate(releases.date, { weekday: "long", day: "numeric", month: "long" }) : today}</p>}
              <h1 ref={heading} tabIndex={-1}>{pageTitle ?? sections[section].label}</h1>
              {pageSubtitle && <p className="mt-1 text-sm text-muted-foreground">{pageSubtitle}</p>}
            </div>
            {canAddIdea && <Button onClick={() => openIdea()}><Plus size={18} />Новая идея</Button>}
            {pageAction}
          </div>
          {section === "today" && (
            <TodayDesk key={releases?.date} userId={cloud?.userId} data={releases} drafts={drafts}>
                <section className="work-section" aria-labelledby="recent-ideas">
                  <div className="section-heading">
                    <h2 id="recent-ideas">Последние идеи</h2>
                    <Link className="section-link" href="/ideas">Все идеи <ArrowUpRight size={15} /></Link>
                  </div>
                  {failed
                    ? <EmptyRow icon={CircleHelp}>Не удалось прочитать сохранённые идеи.</EmptyRow>
                    : ideas.length
                      ? <IdeaList zone={cloud?.settings?.zone} ideas={ideas.slice(0, 3)} />
                      : <EmptyRow icon={Lightbulb}>Здесь появятся ваши заметки.</EmptyRow>}
                </section>
            </TodayDesk>
          )}
          {section === "ideas" && (
            <section className="work-section" aria-label="Сохранённые идеи">
              <p className="local-notice">{cloud ? "Заметки и избранное синхронизируются. Фото и видео доступны в браузере, где вы их добавили." : "Идеи хранятся в этом браузере."}</p>
              {cloud && cloudIds && !failed && (
                <ImportIdeas userId={cloud.userId} candidates={localIdeas.filter((idea) => !cloudIds.has(idea.id))} />
              )}
              {cloud && localFailed && <p className="form-error" role="status">Не удалось прочитать локальные идеи для импорта.</p>}
              {failed
                ? <EmptyRow icon={CircleHelp}>Не удалось прочитать сохранённые идеи.</EmptyRow>
                : ideas.length
                  ? <IdeaBoard categories={cloud?.settings?.categories} zone={cloud?.settings?.zone} ideas={ideas} user={cloud?.userId} edit={openIdea} remove={askToRemove} />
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
            <IdeaDialog categories={cloud?.settings?.categories} dialogRef={dialogRef} cloudUserId={cloud?.userId} editing={editing} onClose={() => setEditing(undefined)} onSaved={() => {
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
