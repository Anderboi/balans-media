"use client";

import { MaterialSourceInput } from "./material-source-input";

import { Clapperboard, FolderPlus, Info, Layers3, Pencil, Plus, Search, Trash2, Upload, X, Video } from "lucide-react";
import { StudioMaterialList, type MaterialTab } from "./studio-material-list";
import { defaultFilters, type LibraryFilters, type LibraryItem } from "@/lib/studio-library";
import { IconButton } from "@/components/ui/icon-button";
import { ScheduleActionMenu } from "@/components/schedule/schedule-action-menu";
import { SchedulePlanningDialog } from "@/components/schedule/schedule-planning-dialog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  changeStudioPackage,
  createStudioMaterial,
  createStudioPackage,
  removeStudioMaterial,
} from "@/app/studio/actions";
import { ImportMaterial } from "@/components/studio/import-material";
import { PackageFolderAction } from "@/components/studio/package-folder-action";
import { Button } from "@/components/ui/button";
import { folderName } from "@/lib/file-layout";
import { ensurePackageFolders, resolveMediaRoot } from "@/lib/media-root";
import {
  formats,
  studioPackageFolder,
  type Format,
  type Platform,
  type StudioItemSummary,
  type StudioPackage,
} from "@/lib/studio";
import {
  QuickCreateReceiver,
  type QuickCreateKind,
} from "@/components/layout/quick-create-receiver";

type PackageChange = {
  entry: StudioPackage;
  kind: "rename" | "delete";
  title: string;
};

export function StudioLibrary({
  userId,
  items,
  packages,
  idea,
  platforms,
  mediaId,
  videosOnly,
  timeZone,
  today,
  zone,
}: {
  videosOnly: boolean;
  timeZone: string;
  today: string;
  mediaId?: string;
  userId: string;
  items: LibraryItem[];
  zone: string;
  packages: StudioPackage[];
  platforms: Platform[];
  idea: { id: string; title: string } | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"material" | "package" | "import" | null>(
    mediaId ? "import" : idea ? "material" : null,
  );
  const [showPackages, setShowPackages] = useState(false);
  const [info, setInfo] = useState(false);
  const [finding, setFinding] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<MaterialTab>("all");
  const [filters, setFilters] = useState<LibraryFilters>(defaultFilters);
  const [initialMedia, setInitialMedia] = useState(mediaId);
  const [packageTitle, setPackageTitle] = useState(idea?.title ?? "");
  const [title, setTitle] = useState(idea?.title ?? "");
  const [format, setFormat] = useState<Format>(videosOnly ? "video" : "article");
  const [sourceUrl, setSourceUrl] = useState("");
  const [videoReady, setVideoReady] = useState(false);
  const [packageId, setPackageId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [folderError, setFolderError] = useState("");
  const [removing, setRemoving] = useState<StudioItemSummary>();
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [deleteError, setDeleteError] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState("");
  const [quickCreateNotice, setQuickCreateNotice] = useState("");

  const materialTitleInput = useRef<HTMLInputElement>(null);
  const deleting = useRef(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const materialsHeading = useRef<HTMLHeadingElement>(null);
  const [packageChange, setPackageChange] = useState<PackageChange>();
  const [packageFeedback, setPackageFeedback] = useState("");
  const [packageError, setPackageError] = useState("");
  const [packageBusy, setPackageBusy] = useState(false);
  const packageWorking = useRef(false);
  const packageDialog = useRef<HTMLDialogElement>(null);
  const packageTitleInput = useRef<HTMLInputElement>(null);
  const packagesHeading = useRef<HTMLHeadingElement>(null);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const packageNames = new Map(
    packages.map((entry) => [entry.id, entry.title]),
  );
  const visibleItems = items.filter(({ id }) => !removed.has(id));
  const editingPackageName = packageChange?.kind === "rename";

  useEffect(() => {
    if (!editingPackageName) return;
    packageTitleInput.current?.focus();
    packageTitleInput.current?.select();
  }, [editingPackageName]);
  useEffect(() => {
    if (mode === "material") {
      materialTitleInput.current?.focus();
    }
  }, [mode]);

  function openPackageChange(
    entry: StudioPackage,
    kind: PackageChange["kind"],
  ) {
    setPackageError("");
    setPackageFeedback("");
    setPackageChange({ entry, kind, title: entry.title });
    packageDialog.current?.showModal();
  }

  async function applyPackageChange() {
    if (!packageChange || packageWorking.current) return;
    const { kind, entry, title } = packageChange;
    if (kind === "rename" && (!title.trim() || title.trim() === entry.title))
      return;
    packageWorking.current = true;
    setPackageBusy(true);
    setPackageError("");
    try {
      const result = await changeStudioPackage(userId, {
        id: entry.id,
        previousTitle: entry.title,
        kind,
        ...(kind === "rename" ? { title } : { confirmed: true }),
      });
      if (result.error) {
        setPackageError(result.error);
        return;
      }
      if (kind === "delete") {
        setPackageId((current) => (current === entry.id ? "" : current));
        setFilters(current => current.packageId === entry.id ? { ...current, packageId: "" } : current);
      }
      setPackageFeedback(
        kind === "rename"
          ? `Пакет переименован в «${title.trim()}».`
          : `Пакет «${entry.title}» удалён.`,
      );
      packageDialog.current?.close();
      if (kind === "delete") packagesHeading.current?.focus();
    } catch {
      setPackageError("Не удалось сохранить изменения пакета.");
    } finally {
      packageWorking.current = false;
      setPackageBusy(false);
    }
  }

  async function confirmDelete() {
    if (!removing || deleting.current) return;
    deleting.current = true;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      const result = await removeStudioMaterial(userId, {
        id: removing.id,
        revision: removing.revision,
        confirmed: true,
      });
      if (result.error) {
        setDeleteError(result.error);
        return;
      }
      setRemoved((current) => new Set([...current, removing.id]));
      setDeleteMessage(`Материал «${removing.title}» удалён.`);
      deleteDialog.current?.close();
      materialsHeading.current?.focus();
    } catch {
      setDeleteError("Не удалось удалить материал. Попробуйте ещё раз.");
    } finally {
      deleting.current = false;
      setDeleteBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "import" || !mode || pending) return;
    const ideaId = idea?.id ?? null;
    const name = mode === "package" ? packageTitle : title;
    const status = format === "video" && !sourceUrl.trim() && videoReady ? "ready" : undefined;
    const key = JSON.stringify([
      mode,
      name,
      format,
      packageId,
      ideaId,
      sourceUrl,
      status,
    ]);
    const previous = attempt.current;
    const id = previous?.key === key ? previous.id : crypto.randomUUID();
    attempt.current = { key, id };
    setPending(true);
    setError("");
    try {
      const result =
        mode === "package"
          ? await createStudioPackage(userId, { id, title: name, ideaId })
          : await createStudioMaterial(userId, {
              id,
              title,
              format,
              ideaId,
              packageId: packageId || null,
              sourceUrl: sourceUrl.trim() || null,
              status,
            });
      if (result.error) {
        setError(result.error);
        return;
      }
      attempt.current = null;
      if (mode === "material") {
        setVideoReady(false);
        router.push(`/studio/${id}`);
      } else {
        setFolderError("");
        try {
          const root = await resolveMediaRoot(userId);
          if (root) await ensurePackageFolders(root, folderName(name, id));
        } catch {
          setFolderError(
            "Пакет сохранён. Проверьте доступ к рабочей папке и нажмите «Создать папки».",
          );
        }
        setMode(null);
        setPackageTitle(idea?.title ?? "");
        setPackageId(id);
        router.refresh();
      }
    } catch {
      setError("Не удалось сохранить. Повторите попытку.");
    } finally {
      setPending(false);
    }
  }

  function open(
    next: "material" | "package" | "import",
    selectedPackage?: string,
  ) {
    setError("");
    if (next !== "package") {
      setShowPackages(false);
      if (videosOnly) setFormat("video");
    }
    setMode(next);
    if (selectedPackage !== undefined) setPackageId(selectedPackage);
  }

  function handleQuickCreate(kind: QuickCreateKind) {
    if (kind === "idea") return;

    if (
      pending ||
      deleteBusy ||
      packageBusy ||
      mode === "import" ||
      mode === "package"
    ) {
      setQuickCreateNotice("Сначала завершите текущее действие.");

      return;
    }

    setQuickCreateNotice("");
    setError("");

    if (mode !== "material") {
      setTitle(idea?.title ?? "");
      setSourceUrl("");
      setVideoReady(false);
      setPackageId("");

      attempt.current = null;

      setFormat(kind === "video" || videosOnly ? "video" : "article");

      setShowPackages(false);
      setMode("material");
    } else {
      // Preserve the current draft.
      if (kind === "video") {
        setFormat("video");
      }

      materialTitleInput.current?.focus();
    }
  }

  return (
    <div className="materials">
      <QuickCreateReceiver scope="studio" onCreate={handleQuickCreate} />
      <section aria-labelledby="studio-materials">
        {quickCreateNotice && (pending || deleteBusy || packageBusy || mode === "import" || mode === "package") && (
          <p className="muted" role="status">{quickCreateNotice}</p>
        )}
        <header className="materials-heading">
          <div className="flex items-center gap-2">
            <h1 id="studio-materials" ref={materialsHeading} tabIndex={-1}>
              {videosOnly ? "Видеоролики" : "Материалы"}
            </h1>
            <IconButton icon={Info} label="О статусах материалов" variant="ghost" size="sm"
              className="max-md:hidden text-muted-foreground" onClick={() => setInfo(true)} />
          </div>
          <div className="hidden items-center gap-2 md:flex">
            <Button variant="ghost" onClick={() => setShowPackages(true)} aria-haspopup="dialog">
              <Layers3 size={18} />Пакеты
            </Button>
            <Button variant="outline" onClick={() => open("import")} aria-haspopup="dialog">
              <Upload size={18} />Импорт
            </Button>
            <Button onClick={() => open("material", "")} aria-haspopup="dialog">
              <Plus size={18} />{videosOnly ? "Создать видео" : "Новый материал"}
            </Button>
          </div>
          <div className="flex items-center md:hidden">
            <IconButton label={finding ? "Закрыть поиск" : "Поиск"} variant="ghost" icon={finding ? X : Search}
              aria-expanded={finding} onClick={() => {
                if (finding) setSearch("");
                setFinding(!finding);
              }} />
            <ScheduleActionMenu label="Действия раздела" actions={[
              { label: videosOnly ? "Все материалы" : "Видеоролики", icon: videosOnly ? Clapperboard : Video,
                href: videosOnly ? "/studio" : "/studio?format=video" },
              { label: videosOnly ? "Создать видео" : "Новый материал", icon: Plus,
                opensDialog: true, onSelect: () => open("material", "") },
              { label: "Импорт", icon: Upload, opensDialog: true, onSelect: () => open("import") },
              { label: "Пакеты", icon: Layers3, opensDialog: true, onSelect: () => setShowPackages(true) },
              { label: "О статусах", icon: Info, opensDialog: true, onSelect: () => setInfo(true) },
            ]} />
          </div>
        </header>
        {info && <SchedulePlanningDialog id="materials-info" title="Статус и публикация" onClose={() => setInfo(false)}>
          <p>Статус показывает готовность материала. Дата и площадки относятся к его выпускам.</p>
          <p className="mt-3">Когда выйдут все выпуски, материал перейдёт в «Опубликованные». До этого у него сохраняется рабочий статус.</p>
        </SchedulePlanningDialog>}
        {mode === "import" && (
          <ImportMaterial
            videosOnly={videosOnly}
            mediaId={initialMedia}
            userId={userId}
            packages={packages}
            idea={idea}
            platforms={platforms}
            onClose={() => {
              setInitialMedia(undefined);
              setMode(null);
            }}
          />
        )}
        {mode === "material" && (
          <SchedulePlanningDialog id="materials-create" title={format === "video" ? "Создать видео" : "Новый материал"}
            busy={pending} onClose={() => setMode(null)}>
          <form className="idea-form" onSubmit={create}>
            {idea && <p className="muted">Из идеи «{idea.title}»</p>}
            <label htmlFor="material-title">Название</label>
            <input
              ref={materialTitleInput}
              id="material-title"
              value={title}
              required
              maxLength={160}
              onChange={(event) => setTitle(event.target.value)}
            />
            <label htmlFor="material-format">Формат</label>
            <select
              id="material-format"
              value={format}
              onChange={(event) => setFormat(event.target.value as Format)}
            >
              {Object.entries(formats).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            {(format === "carousel" || format === "video") && (
              <>
                <label htmlFor="material-source">
                  Ссылка или путь к готовому материалу
                  {format === "video" && <span> · необязательно</span>}
                </label>
                <MaterialSourceInput
                  id="material-source"
                  required={format === "carousel"}
                  value={sourceUrl}
                  onChange={setSourceUrl}
                />
                {format === "video" && !sourceUrl.trim() && (
                  <>
                    <label className="materials-check">
                      <input
                        type="checkbox"
                        checked={videoReady}
                        onChange={(event) =>
                          setVideoReady(event.target.checked)
                        }
                        aria-describedby="material-video-ready-hint"
                      />
                      Ролик готов к публикации
                    </label>
                    <p id="material-video-ready-hint" className="muted">
                      Отметьте, если ролик готов и хранится на другом устройстве
                      или вне Studio.
                    </p>
                  </>
                )}
              </>
            )}
            <label htmlFor="material-package">Контент-пакет</label>
            <select
              id="material-package"
              value={packageId}
              onChange={(event) => setPackageId(event.target.value)}
            >
              <option value="">Самостоятельный материал</option>
              {packages.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title}
                </option>
              ))}
            </select>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setMode(null)}
              >
                Отмена
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Создаём…" : "Открыть редактор"}
              </Button>
            </div>
          </form>
          </SchedulePlanningDialog>
        )}
        {deleteMessage && (
          <p className="muted" role="status">
            {deleteMessage}
          </p>
        )}
        <StudioMaterialList
          videosOnly={videosOnly}
          timeZone={timeZone}
          today={today}
          search={search}
          finding={finding}
          setSearch={setSearch}
          selected={selected}
          setSelected={setSelected}
          filters={filters}
          onFilters={setFilters}
          userId={userId}
          platforms={platforms}
          zone={zone}
          items={visibleItems}
          packageNames={packageNames}
          disabled={pending || mode === "import"}
          onRemove={(item) => {
            setDeleteError("");
            setDeleteMessage("");
            setRemoving(item);
            deleteDialog.current?.showModal();
          }}
        />
      </section>
      <dialog
        ref={deleteDialog}
        className="idea-dialog removal-dialog"
        aria-labelledby="studio-delete-title"
        aria-describedby="studio-delete-description"
        onCancel={(event) => {
          if (deleting.current) event.preventDefault();
        }}
        onClose={() => setRemoving(undefined)}
      >
        <div className="dialog-heading">
          <h2 id="studio-delete-title">Удалить материал?</h2>
        </div>
        <p id="studio-delete-description">
          «{removing?.title}» и его выпуски будут удалены из Studio, графика и
          архива. Действие необратимо. Файлы на диске и опубликованные посты на
          площадках сохранятся.
        </p>
        {deleteError && (
          <p className="form-error" role="alert">
            {deleteError}
          </p>
        )}
        <div className="form-actions">
          <Button
            variant="ghost"
            disabled={deleteBusy}
            onClick={() => deleteDialog.current?.close()}
          >
            Отмена
          </Button>
          <Button
            variant="outline"
            className="border-destructive text-destructive"
            disabled={deleteBusy || !removing}
            onClick={confirmDelete}
          >
            {deleteBusy ? "Удаляем…" : "Удалить материал"}
          </Button>
        </div>
      </dialog>
      {showPackages && <SchedulePlanningDialog id="materials-packages" title="Контент-пакеты" drawer
        busy={pending || packageBusy} onClose={() => {
          setShowPackages(false);
          if (mode === "package") setMode(null);
        }}>
      <section aria-labelledby="studio-packages">
        <div className="section-heading studio-heading">
          <h2 id="studio-packages" ref={packagesHeading} tabIndex={-1}>
            Пакеты · {packages.length}
          </h2>
          <Button
            variant="outline"
            disabled={pending || mode === "import"}
            onClick={() => open("package")}
          >
            <FolderPlus size={17} />
            Новый пакет
          </Button>
        </div>
        {folderError && (
          <p className="form-error" role="status">
            {folderError}
          </p>
        )}
        {packageFeedback && (
          <p className="muted" role="status">
            {packageFeedback}
          </p>
        )}
        {mode === "package" && (
          <form className="idea-form studio-create" onSubmit={create}>
            {idea && <p className="muted">Из идеи «{idea.title}»</p>}
            <label htmlFor="package-title">Название пакета</label>
            <input
              id="package-title"
              value={packageTitle}
              required
              maxLength={160}
              onChange={(event) => setPackageTitle(event.target.value)}
            />
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setMode(null)}
              >
                Отмена
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Создаём…" : "Создать пакет"}
              </Button>
            </div>
          </form>
        )}
        {packages.length ? (
          <ul className="package-list">
            {packages.map((entry) => (
              <li key={entry.id}>
                <div className="package-item-heading">
                  <button type="button" className="materials-package-link"
                    disabled={pending} title="Показать материалы пакета"
                    onClick={() => {
                      setShowPackages(false);
                      setMode(null);
                      setSearch("");
                      setSelected("all");
                      setFilters({ ...defaultFilters, packageId: entry.id });
                    }}>
                    {entry.title} · {visibleItems.filter(item => item.package_id === entry.id).length}
                  </button>
                  <div className="package-item-actions">
                    <Button
                      variant="ghost"
                      disabled={pending || mode === "import"}
                      title="Переименовать пакет"
                      aria-label={`Переименовать пакет «${entry.title}»`}
                      onClick={() => openPackageChange(entry, "rename")}
                    >
                      <Pencil size={17} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={pending || mode === "import"}
                      title="Удалить пакет"
                      className="studio-delete"
                      aria-label={`Удалить пакет «${entry.title}»`}
                      onClick={() => openPackageChange(entry, "delete")}
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  disabled={pending || mode === "import"}
                  onClick={() => open("material", entry.id)}
                >
                  Добавить материал
                </Button>
                <PackageFolderAction
                  account={userId}
                  folder={studioPackageFolder(entry)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="studio-empty">
            Пакеты объединяют материалы одной темы.
          </p>
        )}
      </section>
      </SchedulePlanningDialog>}
      <dialog
        ref={packageDialog}
        className="idea-dialog removal-dialog"
        aria-labelledby="package-change-title"
        aria-describedby={
          packageChange?.kind === "delete"
            ? "package-remove-description"
            : undefined
        }
        onCancel={(event) => {
          if (packageWorking.current) event.preventDefault();
        }}
        onClose={() => setPackageChange(undefined)}
      >
        <div className="dialog-heading">
          <h2 id="package-change-title">
            {packageChange?.kind === "rename"
              ? "Переименовать пакет"
              : "Удалить пакет?"}
          </h2>
        </div>
        <form
          className="idea-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (packageChange?.kind === "rename") void applyPackageChange();
          }}
        >
          {packageChange?.kind === "rename" ? (
            <>
              <label htmlFor="package-new-name">Новое название</label>
              <input
                ref={packageTitleInput}
                id="package-new-name"
                maxLength={160}
                required
                value={packageChange.title}
                disabled={packageBusy}
                onChange={(event) =>
                  setPackageChange({
                    ...packageChange,
                    title: event.target.value,
                  })
                }
              />
            </>
          ) : (
            <p id="package-remove-description">
              Материалы пакета «{packageChange?.entry.title}» станут
              самостоятельными. График публикаций и рабочая папка сохранятся.
            </p>
          )}
          {packageError && (
            <p className="form-error" role="alert">
              {packageError}
            </p>
          )}
          <div className="form-actions">
            <Button
              variant="ghost"
              disabled={packageBusy}
              onClick={() => packageDialog.current?.close()}
            >
              Отмена
            </Button>
            {packageChange?.kind === "rename" ? (
              <Button
                type="submit"
                disabled={
                  packageBusy ||
                  !packageChange.title.trim() ||
                  packageChange.title.trim() === packageChange.entry.title
                }
              >
                {packageBusy ? "Сохраняем…" : "Сохранить"}
              </Button>
            ) : (
              <Button
                variant="outline"
                className="border-destructive text-destructive"
                disabled={packageBusy || !packageChange}
                onClick={applyPackageChange}
              >
                {packageBusy ? "Удаляем…" : "Удалить пакет"}
              </Button>
            )}
          </div>
        </form>
      </dialog>
    </div>
  );
}
