"use client";

import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  Lightbulb,
  Plus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { IdeaDraft } from "@/components/idea-capture";
import { IdeaBoard } from "@/components/idea-board";
import { IdeaDialog } from "@/components/idea-dialog";
import { ImportIdeas } from "@/components/import-ideas";
import { TodayDesk } from "@/components/today-desk";
import { Button, buttonVariants } from "@/components/ui/button";
import todayStyles from "./today-desk.module.css";
import { changeCloudIdea } from "@/app/idea-actions";
import {
  changeLocalIdea,
  snapshotIdeas,
  storageUnavailable,
  subscribeIdeas,
} from "@/lib/idea-storage";
import { readIdeas, type Idea } from "@/lib/ideas";
import { sections, type Section } from "@/lib/sections";
import type { StudioItemSummary } from "@/lib/studio";
import type { TodayData } from "@/lib/today";
import { dateInZone, displayDate } from "@/lib/publications";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { sectionIcons } from "@/components/layout/app-sidebar";
import type { StudioSection } from "@/lib/studio-navigation";
import { QuickCreateReceiver } from "@/components/layout/quick-create-receiver";

const dateFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
const noteDateFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    day: "numeric",
    month: "short",
  });

function subscribeDate(onChange: () => void) {
  const timer = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(timer);
}

function IdeaList({
  ideas,
  zone = "Europe/Moscow",
}: {
  ideas: Idea[];
  zone?: string;
}) {
  return (
    <ul className="idea-list">
      {ideas.map((idea) => (
        <li key={idea.id}>
          <details>
            <summary>
              <Lightbulb size={18} />
              <strong>{idea.title}</strong>
              <time dateTime={idea.createdAt}>
                {noteDateFormatter(zone).format(new Date(idea.createdAt))}
              </time>
              <ChevronDown size={16} />
            </summary>
            {idea.note ? (
              <p>{idea.note}</p>
            ) : (
              <p className="muted">Заметка пуста.</p>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}

function EmptyRow({
  icon: Icon,
  children,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <div className="empty-row">
      <span className="empty-icon">
        <Icon size={20} />
      </span>
      <p>{children}</p>
    </div>
  );
}

const upcomingSections = {
  schedule: [
    "График появится после подключения публикаций.",
    "Здесь будут недельная и месячная сетки.",
  ],
  studio: [
    "Studio доступна после подключения Supabase.",
    "Войдите, чтобы создавать материалы и сохранять их в рабочей области.",
  ],
  media: [
    "Медиатека доступна после входа.",
    "Войдите в рабочую область для доступа к локальным файлам.",
  ],
  archive: [
    "Архив появится после подключения публикаций.",
    "Здесь будут опубликованные материалы и ссылки на них.",
  ],
  settings: [
    "Настройки доступны после входа.",
    "Войдите в рабочую область, чтобы настроить Studio и график.",
  ],
};

type CloudWorkspace = {
  settings?: import("@/lib/workspace-settings").Preferences;
  userId: string;
  ideas: Idea[];
  failed: boolean;
  knownIdeaIds?: string[];
};

export function Workspace({
  section,
  studioSection,
  cloud,
  children,
  pageTitle,
  embeddedHeading = false,
  pageSubtitle,
  wide,
  pageAction,
  drafts,
  releases,
}: {
  section: Section;
  studioSection?: StudioSection;
  cloud?: CloudWorkspace;
  children?: ReactNode;
  pageTitle?: string;
  embeddedHeading?: boolean;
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
  const [draft, setDraft] = useState<IdeaDraft>();
  const [editing, setEditing] = useState<Idea>();
  const [removing, setRemoving] = useState<Idea>();
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const announcement = useRef<HTMLParagraphElement>(null);
  const rawIdeas = useSyncExternalStore(
    subscribeIdeas,
    snapshotIdeas,
    () => undefined,
  );
  const today = useSyncExternalStore(
    subscribeDate,
    () =>
      dateFormatter(cloud?.settings?.zone ?? "Europe/Moscow").format(
        new Date(),
      ),
    () => "",
  );
  useEffect(() => {
    if (!releases) return;
    const checkDate = () => {
      if (!document.hidden && dateInZone(releases.timeZone) !== releases.date)
        router.refresh();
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

  function openIdea(idea?: Idea, capture?: IdeaDraft) {
    setDraft(capture);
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
          kind: "delete",
          confirmed: true,
          id: removing.id,
          revision: removing.revision,
        });
        if (result.error) {
          setRemoveError(result.error);
          return;
        }
        router.refresh();
      } else {
        await changeLocalIdea(removing, null);
      }
      removeDialog.current?.close();
      heading.current?.focus();
      if (announcement.current)
        announcement.current.textContent = "Идея удалена.";
    } catch (error) {
      setRemoveError(
        error instanceof Error && error.message.startsWith("Идея изменилась")
          ? error.message
          : "Не удалось удалить идею. Попробуйте ещё раз.",
      );
    } finally {
      removingNow.current = false;
      setRemoveBusy(false);
    }
  }

  const canAddIdea = section === "today" || section === "ideas";
  const ideas = cloud?.ideas ?? localIdeas;
  const failed = cloud?.failed ?? localFailed;
  const cloudIds =
    cloud && section === "ideas"
      ? new Set(cloud.knownIdeaIds ?? cloud.ideas.map((idea) => idea.id))
      : null;

  return (
    <WorkspaceShell
      section={section}
      signedIn={Boolean(cloud)}
      wide={wide}
      studioSection={studioSection}
    >
      {!embeddedHeading && (section !== "ideas" || failed) && <div className={section === "today" ? todayStyles.header : "page-heading"}>
        <div>
          {section === "today" && (
            <p className="date-line">
              {releases
                ? displayDate(releases.date, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })
                : today}
            </p>
          )}
          <h1 ref={heading} tabIndex={-1}>
            {pageTitle ?? sections[section].label}
          </h1>
          {pageSubtitle && (
            <p className="mt-1 text-sm text-muted-foreground">{pageSubtitle}</p>
          )}
        </div>
        {section === "today" ? (
          <div className={todayStyles.tools}>
            <Link href="/schedule" className={buttonVariants({ variant: "ghost" })} aria-label="График">
              <CalendarDays size={18} aria-hidden /><span>График</span>
            </Link>
            <Button variant="outline" onClick={() => openIdea()} aria-label="Новая идея">
              <Plus size={18} className={todayStyles.plus} aria-hidden />
              <Lightbulb size={20} className={todayStyles.bulb} aria-hidden /><span>Новая идея</span>
            </Button>
          </div>
        ) : canAddIdea && (
          <Button onClick={() => openIdea()}>
            <Plus size={18} />
            Новая идея
          </Button>
        )}
        {pageAction}
      </div>}
      {section === "today" && (
        <TodayDesk
          key={releases?.date}
          userId={cloud?.userId}
          data={releases}
          drafts={drafts}
        >
          <section className="work-section" aria-labelledby="recent-ideas">
            <div className="section-heading">
              <h2 id="recent-ideas">Последние идеи</h2>
              <Link className="section-link" href="/ideas">
                Все идеи <ArrowUpRight size={15} />
              </Link>
            </div>
            {failed ? (
              <EmptyRow icon={CircleHelp}>
                Не удалось прочитать сохранённые идеи.
              </EmptyRow>
            ) : ideas.length ? (
              <IdeaList
                zone={cloud?.settings?.zone}
                ideas={ideas.slice(0, 3)}
              />
            ) : (
              <EmptyRow icon={Lightbulb}>Здесь появятся ваши заметки.</EmptyRow>
            )}
          </section>
        </TodayDesk>
      )}
      {section === "ideas" && (
        <section aria-label="Сохранённые идеи">
          {failed ? (
            <EmptyRow icon={CircleHelp}>
              Не удалось прочитать сохранённые идеи.
            </EmptyRow>
          ) : (
            <IdeaBoard
              heading={heading}
              categories={cloud?.settings?.categories}
              zone={cloud?.settings?.zone}
              ideas={ideas}
              user={cloud?.userId}
              expand={(capture) => openIdea(undefined, capture)}
              edit={openIdea}
              remove={askToRemove}
            >
              {cloud && cloudIds && (
                <ImportIdeas
                  userId={cloud.userId}
                  candidates={localIdeas.filter((idea) => !cloudIds.has(idea.id))}
                />
              )}
              {cloud && localFailed && (
                <p className="form-error" role="status">
                  Не удалось прочитать локальные идеи для импорта.
                </p>
              )}
            </IdeaBoard>
          )}
        </section>
      )}
      {children}
      {section !== "today" && section !== "ideas" && !children && (
        <section
          className="work-section future-section"
          aria-label="Состояние раздела"
        >
          <EmptyRow icon={sectionIcons[section]}>
            {upcomingSections[section][0]}
          </EmptyRow>
          <p className="muted">{upcomingSections[section][1]}</p>
        </section>
      )}
      <p className="sr-only" ref={announcement} role="status" />

      {section === "ideas" && (
        <QuickCreateReceiver
          scope="ideas"
          onCreate={() => {
            if (!dialogRef.current?.open) {
              openIdea();
            }
          }}
        />
      )}

      {canAddIdea && (
        <IdeaDialog
          categories={cloud?.settings?.categories}
          dialogRef={dialogRef}
          cloudUserId={cloud?.userId}
          editing={editing}
          draft={draft}
          onClose={() => {
            setEditing(undefined);
            setDraft(undefined);
          }}
          onSaved={() => {
            if (cloud) router.refresh();
            if (announcement.current)
              announcement.current.textContent = "Идея сохранена.";
          }}
        />
      )}
      {section === "ideas" && (
        <dialog
          ref={removeDialog}
          className="idea-dialog removal-dialog"
          aria-labelledby="idea-remove-title"
          aria-describedby="idea-remove-description"
          onCancel={(event) => {
            if (removingNow.current) event.preventDefault();
          }}
          onClose={() => setRemoving(undefined)}
        >
          <div className="dialog-heading">
            <h2 id="idea-remove-title">Удалить идею?</h2>
          </div>
          <p id="idea-remove-description">
            Заметка «{removing?.title}» будет удалена. Созданные из неё
            материалы и пакеты останутся в Studio.
          </p>
          {removeError && (
            <p className="form-error" role="alert">
              {removeError}
            </p>
          )}
          <div className="form-actions">
            <Button
              variant="ghost"
              disabled={removeBusy}
              onClick={() => removeDialog.current?.close()}
            >
              Отмена
            </Button>
            <Button
              variant="outline"
              className="border-destructive text-destructive"
              disabled={removeBusy || !removing}
              onClick={confirmRemove}
            >
              {removeBusy ? "Удаляем…" : "Удалить идею"}
            </Button>
          </div>
        </dialog>
      )}
    </WorkspaceShell>
  );
}
