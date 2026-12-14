"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveMontage } from "@/app/studio/montage-actions";
import { saveVideoTemplate } from "@/app/studio/template-actions";
import { MediaPicker } from "@/components/media-library";
import { Button, buttonVariants } from "@/components/ui/button";
import { CaptionInputs } from "@/components/studio/caption-inputs";
import { EditorSaveStatus } from "@/components/studio/editor-save-status";
import { LocalDraftBanner } from "@/components/studio/local-draft-banner";
import { WorkspaceFolderControl, useWorkspaceFolder } from "@/components/studio/workspace-folder";
import { useEditorAutosave } from "@/components/studio/use-editor-autosave";
import { importVideoAssets, inspectVideoAsset, replaceVideoAsset, restoreVideoAssets, videoAccept } from "@/lib/video/browser-assets";
import { compileSceneTimeline } from "@/lib/video/scene-plan";
import { demoAssets, demoScene, demoUrls } from "@/lib/video/scene-demo";
import { describeMissingSources, missingAssets, type EditPlan } from "@/lib/video/edit-plan";
import { ExportDiagnosticError } from "@/video/export-diagnostics";
import { ReselectSource, SourceRecovery } from "./source-recovery";
import type { SourceProblem } from "@/lib/video/source-recovery";
import { MissingSources, SourcesStatus } from "@/components/studio/missing-sources";
import { readLocalDraft, removeLocalDraft, type LocalDraft } from "@/lib/video/local-draft";
import type { VideoAsset, VideoProject } from "@/lib/video/model";
import { layouts, mediaDefinitions, motions, textDefinitions, transitions, type LayoutId, type MotionId, type SceneSpec } from "@/lib/video/scene-registry";
import { approvalBlockers, toDefinition, type ApprovalMap, type TemplateRecord } from "@/lib/video/video-template";
import { browserRenderProvider } from "@/video/browser-renderer";
import { prepareSceneTypography } from "@/video/scene-typography";
import { LabPlayer } from "./motion-lab";
import styles from "./motion-lab.module.css";

type TemplateInput = { title: string; scenes: SceneSpec[]; experimental: boolean; approvals: ApprovalMap; record?: TemplateRecord };
type ProjectInput = { itemId: string; project: VideoProject; revision: number };
type DraftValue = { title: string; scenes: SceneSpec[]; experimental: boolean; assets?: VideoAsset[] };
const newTemplateDraftKey = "balans:new-template-draft";

function newTemplateDraftId() {
  if (typeof window === "undefined") return crypto.randomUUID();
  try {
    const existing = window.localStorage.getItem(newTemplateDraftKey);
    if (existing) return existing;
    const id = crypto.randomUUID();
    window.localStorage.setItem(newTemplateDraftKey, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function SceneWorkshop({ userId, workspaceId, template, video }: {
  userId: string; workspaceId?: string; template?: TemplateInput; video?: ProjectInput;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(template?.title ?? video?.project.title ?? "");
  const [scenes, setScenes] = useState(template?.scenes ?? video?.project.sceneProject?.scenes ?? []);
  const [selected, setSelected] = useState(scenes[0]?.id);
  const [experimental, setExperimental] = useState(template?.experimental ?? false);
  const [version, setVersion] = useState(template?.record?.version ?? video?.revision);
  const [hasRecord, setHasRecord] = useState(Boolean(template?.record));
  const [assets, setAssets] = useState<VideoAsset[]>(template ? demoAssets : video?.project.assets ?? []);
  const [urls, setUrls] = useState<Record<string, string>>(template ? demoUrls : {});
  const [sourceIssues, setSourceIssues] = useState<Record<string, SourceProblem>>({});
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [restoring, setRestoring] = useState(Boolean(video));
  const [draftCandidate, setDraftCandidate] = useState<LocalDraft<DraftValue>>();
  const [prepared, setPrepared] = useState<{ source: EditPlan; plan: EditPlan }>();
  const [availableLayout, setLayout] = useState<LayoutId>("F01");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [download, setDownload] = useState<{ plan: EditPlan; url: string }>();
  const sources = useRef<Record<string, File>>({});
  const [failedId, setFailedId] = useState<string>();
  const failedAsset = assets.find(({ id }) => id === failedId);
  const ownedUrls = useRef(new Set<string>());
  const [draftId] = useState(() => template?.record?.id ?? newTemplateDraftId());
  const renderController = useRef<AbortController | null>(null);
  const draftValue = useMemo<DraftValue>(() => ({ title, scenes, experimental, ...(video ? { assets } : {}) }),
    [assets, experimental, scenes, title, video]);
  const initialDraftValueRef = useRef(JSON.stringify(draftValue));
  const draftIdentity = useMemo(() => ({
    userId, workspaceId: workspaceId ?? "personal", kind: video ? "montage" as const : "template" as const,
    id: video?.itemId ?? draftId,
  }), [draftId, userId, video, workspaceId]);
  const raw = useMemo(() => compileSceneTimeline(scenes, assets), [scenes, assets]);
  const scene = scenes.find(({ id }) => id === selected) ?? scenes[0];
  const index = scenes.findIndex((entry) => entry === scene);
  const plan = prepared?.source === raw ? prepared.plan : undefined;
  const missing = missingAssets(raw, urls);
  const missingDetails = describeMissingSources(raw, urls, assets);
  const blockers = template ? approvalBlockers(toDefinition(scenes, experimental), template.approvals) : [];
  const ready = plan && !restoring && !plan.issues.some(({ level }) => level === "error") && missing.length === 0 && !blockers.length;
  const allowed = (kind: "layout" | "motion", id: LayoutId | MotionId, componentVersion: number) => {
    const status = template?.approvals[`${kind}:${id}:v${componentVersion}`] ?? "Draft";
    return status === "Approved" || (experimental && status === "Draft");
  };
  const folder = useWorkspaceFolder(userId);
  const autosave = useEditorAutosave<DraftValue>({
    identity: draftIdentity, value: draftValue, revision: version ?? 0,
    enabled: !busy && !draftCandidate && !restoring && !blockers.length && Boolean(title.trim()) && (Boolean(video) || hasRecord),
    save: async (value, currentRevision) => {
      if (video) {
        const projectScene = video.project.sceneProject;
        if (!projectScene) return { error: "Проект сцен недоступен." };
        const linked = new Set(value.scenes.flatMap(({ mediaSlots }) => Object.values(mediaSlots).map(({ assetId }) => assetId)));
        const project = {
          ...video.project, assets: (value.assets ?? assets).filter(({ id }) => linked.has(id)),
          sceneProject: { ...projectScene, scenes: value.scenes },
        };
        const result = await saveMontage(userId, { id: video.itemId, revision: currentRevision, project });
        return "error" in result ? result : { revision: result.revision };
      }
      if (!template) return { error: "Шаблон недоступен." };
      const result = await saveVideoTemplate(userId, {
        id: draftId, version: hasRecord ? currentRevision : undefined,
        title: value.title, definition: toDefinition(value.scenes, value.experimental),
      });
      return "error" in result ? result : { revision: result.version };
    },
    onRevision: setVersion,
  });

  useEffect(() => {
    const files = ownedUrls.current;
    return () => {
      for (const url of files) URL.revokeObjectURL(url);
      files.clear();
      renderController.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!video) return;
    let active = true;
    const owned = ownedUrls.current;
    void restoreVideoAssets(userId, video.itemId, video.project.assets, (issues) => { if (active) setSourceIssues(issues); }).then((files) => {
      if (!active) return;
      sources.current = { ...files, ...sources.current };
      const restored = Object.fromEntries(Object.entries(files).map(([id, file]) => {
        const url = URL.createObjectURL(file);
        owned.add(url);
        return [id, url];
      }));
      setUrls((current) => ({ ...restored, ...current }));
    }).catch(() => { if (active) setFeedback("Часть исходников недоступна на этом устройстве."); })
      .finally(() => { if (active) setRestoring(false); });
    return () => { active = false; };
  }, [userId, video]);
  useEffect(() => {
    let active = true;
    void readLocalDraft<DraftValue>(draftIdentity).then((record) => {
      if (!active || !record) return;
      if (JSON.stringify(record.data) === initialDraftValueRef.current) {
        void removeLocalDraft(draftIdentity).catch(() => undefined);
        return;
      }
      setDraftCandidate(record);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [draftIdentity]);
  useEffect(() => {
    if (autosave.status !== "local" && autosave.status !== "error" && autosave.status !== "conflict") return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [autosave.status]);
  useEffect(() => {
    let active = true;
    void prepareSceneTypography(raw).then((resolved) => { if (active) setPrepared({ source: raw, plan: resolved }); })
      .catch(() => { if (active) setFeedback("Не удалось подготовить типографику."); });
    return () => { active = false; };
  }, [raw]);

  function update(patch: Partial<SceneSpec>) {
    setScenes((previous) => previous.map((entry) => entry.id === scene.id ? { ...entry, ...patch } : entry));
  }
  function changeMedia(id: string, patch: Partial<SceneSpec["mediaSlots"][string]>) {
    update({ mediaSlots: { ...scene.mediaSlots, [id]: { ...scene.mediaSlots[id], ...patch } } });
  }
  function add(layout: LayoutId) {
    const added = demoScene(layout, crypto.randomUUID());
    const approvedMotions = Object.keys(motions).filter((id) => allowed("motion", id as MotionId, motions[id as MotionId].version)) as MotionId[];
    for (const [slot, media] of Object.entries(added.mediaSlots)) {
      const current = added.motion[slot];
      if (!current || !approvedMotions.includes(current)) {
        const first = approvedMotions.find((id) => !motions[id].needsCover || media.fit === "cover");
        if (first) added.motion[slot] = first;
      }
    }
    setScenes([...scenes, added]);
    setSelected(added.id);
  }
  function move(direction: number) {
    const next = [...scenes];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setScenes(next);
  }
  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setFeedback("");
    try { await action(); }
    catch (error) {
      if (error instanceof ExportDiagnosticError) setFailedId(error.diagnostics.failedAssetId);
      setFeedback(error instanceof Error ? error.message : "Не удалось выполнить операцию.");
    }
    finally { setBusy(false); }
  }
  async function upload(slot: string, file: File, handle?: FileSystemFileHandle) {
    const asset = video
      ? (await importVideoAssets(userId, video.itemId, "scenes", [{ file, handle }]))[0].asset
      : await inspectVideoAsset(file, "scenes");
    const definition = mediaDefinitions(scene.layoutId)[slot];
    if (definition.landscape && (!asset.dimensions || asset.dimensions.width <= asset.dimensions.height)) {
      throw new Error("Cinema требует горизонтальный исходник.");
    }
    const url = URL.createObjectURL(file);
    ownedUrls.current.add(url);
    sources.current[asset.id] = file;
    setAssets((previous) => [...previous, asset]);
    setUrls((previous) => ({ ...previous, [asset.id]: url }));
    changeMedia(slot, { assetId: asset.id, trimInFrames: 0 });
  }
  async function save() {
    if (template) {
      const result = await saveVideoTemplate(userId, { id: draftId, version, title, definition: toDefinition(scenes, experimental) });
      if ("error" in result) throw new Error(result.error);
      setVersion(result.version);
      setHasRecord(true);
      autosave.markCurrentAsSaved();
      setFeedback("Шаблон сохранён.");
      if (!template.record) {
        try { window.localStorage.removeItem(newTemplateDraftKey); } catch { /* storage is optional */ }
        router.replace(`/studio/templates?edit=${result.id}`);
      }
      return;
    }
    if (video?.project.sceneProject) {
      const linked = new Set(scenes.flatMap(({ mediaSlots }) => Object.values(mediaSlots).map(({ assetId }) => assetId)));
      const project = { ...video.project, assets: assets.filter(({ id }) => linked.has(id)),
        sceneProject: { ...video.project.sceneProject, scenes } };
      const result = await saveMontage(userId, { id: video.itemId, revision: version, project });
      if ("error" in result) throw new Error(result.error);
      setVersion(result.revision);
      autosave.markCurrentAsSaved();
      setFeedback("Видеопроект сохранён.");
    }
  }

  async function restoreDraft() {
    if (!draftCandidate) return;
    const candidate = draftCandidate;
    setTitle(candidate.data.title);
    setScenes(candidate.data.scenes);
    setExperimental(candidate.data.experimental);
    if (video && candidate.data.assets) {
      setAssets(candidate.data.assets);
      setRestoring(true);
      try {
        const found = await restoreVideoAssets(userId, video.itemId, candidate.data.assets, setSourceIssues);
        acceptSources(found, "");
      } finally {
        setRestoring(false);
      }
    }
    setSelected(candidate.data.scenes[0]?.id);
    setDraftCandidate(undefined);
    setFeedback("Локальный черновик восстановлен.");
  }

  function discardDraft() {
    if (!draftCandidate) return;
    const identity = draftIdentity;
    setDraftCandidate(undefined);
    void removeLocalDraft(identity).catch(() => undefined);
    autosave.markCurrentAsSaved();
    setFeedback("Оставлена серверная версия проекта.");
  }
  async function render() {
    if (!ready) return;
    const controller = new AbortController();
    renderController.current = controller;
    try {
      setFailedId(undefined);
      const blob = await browserRenderProvider.render({ plan, files: sources.current, assets }, controller.signal,
        (progress) => setFeedback(`Рендеринг видео · ${Math.round(progress * 100)}%`), setFeedback);
      controller.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      ownedUrls.current.add(url);
      if (download) { URL.revokeObjectURL(download.url); ownedUrls.current.delete(download.url); }
      setDownload({ plan: raw, url });
      setFeedback("Экспорт завершён. MP4 готов к скачиванию.");
    } finally { renderController.current = null; }
  }

  function replaceSource(asset: VideoAsset, file: File) {
    if (!video) return;
    void perform(async () => {
      const next = await replaceVideoAsset(userId, video.itemId, asset, file);
      const previous = urls[asset.id];
      if (previous && ownedUrls.current.delete(previous)) URL.revokeObjectURL(previous);
      sources.current[asset.id] = file;
      const url = URL.createObjectURL(file);
      ownedUrls.current.add(url);
      setUrls((current) => ({ ...current, [asset.id]: url }));
      setAssets((current) => current.map((entry) => entry.id === next.id ? next : entry));
      setFailedId(undefined);
      setFeedback("Файл заменён. Настройки сцен сохранены.");
    });
  }

  function acceptSources(found: Record<string, File>, message: string) {
    sources.current = { ...found, ...sources.current };
    const restored = Object.fromEntries(Object.entries(found).map(([id, file]) => {
      const url = URL.createObjectURL(file);
      ownedUrls.current.add(url);
      return [id, url];
    }));
    setUrls((current) => ({ ...restored, ...current }));
    setRecoveryMessage(message);
  }

  const selectable = (Object.keys(layouts) as LayoutId[]).filter((id) => allowed("layout", id, layouts[id].version));
  const addLayout = selectable.includes(availableLayout) ? availableLayout : selectable[0];
  return <>
    {video && <WorkspaceFolderControl folder={folder} />}
    {recoveryMessage && <p role="status" className="my-2 text-sm">{recoveryMessage}</p>}
    {video && !restoring && <SourceRecovery userId={userId} itemId={video.itemId} assets={assets}
      sources={missingDetails} onReplace={replaceSource} issues={sourceIssues} disabled={busy || !!draftCandidate} onRestore={acceptSources}
      onRetry={async () => {
        setRestoring(true);
        try {
          const found = await restoreVideoAssets(userId, video.itemId, assets.filter(({ id }) => !urls[id]), setSourceIssues);
          acceptSources(found, "Проверка завершена. Найдено файлов: " + Object.keys(found).length + ".");
        } finally { setRestoring(false); }
      }} />}
    <EditorSaveStatus status={autosave.status} message={autosave.message} />
    {draftCandidate && <LocalDraftBanner savedAt={draftCandidate.savedAt} draftRevision={draftCandidate.revision}
      serverRevision={version ?? 0} busy={busy} onRestore={restoreDraft} onDiscard={discardDraft} />}
    <div className={styles.grid}>
      <section className="work-section" aria-label="Сцены">
        <h2>Сцены</h2>
        {template && <>
          <label className={styles.label}>Название шаблона<input value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className={styles.controls}><input type="checkbox" checked={experimental} disabled={busy}
            onChange={(event) => setExperimental(event.target.checked)} /> Экспериментальный режим</label>
          {experimental && <p className="muted" role="status">Разрешены черновые компоненты Draft.</p>}
          {addLayout ? <div className={styles.controls}>
            <label className={styles.label}>Макет<select value={addLayout} onChange={(event) => setLayout(event.target.value as LayoutId)}>
              {selectable.map((id) => <option key={id} value={id}>{id} · {layouts[id].title}</option>)}
            </select></label>
            <Button variant="outline" disabled={busy || scenes.length >= 30} onClick={() => add(addLayout)}>Добавить сцену</Button>
          </div> : <p className="muted">Утвердите макет и пресет в Motion Lab или включите экспериментальный режим.</p>}
        </>}
        {video && <p className="muted">Версия шаблона {video.project.sceneProject?.version}</p>}
        {scenes.map((item, i) => <div className={styles.entry} key={item.id}>
          <Button variant={item.id === scene?.id ? "default" : "outline"} onClick={() => setSelected(item.id)}>
            {i + 1} · {item.layoutId} · {item.durationInFrames} к.
          </Button>
        </div>)}
        {template && scene && <div className={styles.controls}>
          <Button variant="outline" aria-label="Сцена выше" disabled={busy || index === 0} onClick={() => move(-1)}>↑</Button>
          <Button variant="outline" aria-label="Сцена ниже" disabled={busy || index === scenes.length - 1} onClick={() => move(1)}>↓</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setScenes(scenes.filter(({ id }) => id !== scene.id))}>Убрать сцену</Button>
        </div>}
      </section>
      <section className="work-section" aria-label="Предпросмотр">
        <h2>Предпросмотр</h2>
        {blockers.length > 0 && <p className="form-error" role="status">Недоступные компоненты — {blockers.join(", ")}.</p>}
        {ready && scene ? <LabPlayer plan={plan} urls={urls} selected={scene.id} safe={false} slots={false} />
          : <p className={styles.placeholder}>{restoring ? "Исходники восстанавливаются…" : video ? "Заполните обязательные слоты" : "Добавьте сцену для предпросмотра"}</p>}
        {(video || scenes.length > 0) && plan?.issues.map(({ message }, i) => <p key={i} className="muted">{message}</p>)}
        <SourcesStatus restoring={restoring} allAvailable={Boolean(video) && Boolean(ready)} />
        {!restoring && video && missing.length > 0 && <MissingSources sources={missingDetails.filter((source) => !assets.some(({ id }) => id === source.id))} />}
        <div className={styles.controls}>
          <Button disabled={busy || autosave.saving || Boolean(draftCandidate) || !scenes.length || blockers.length > 0 || Boolean(template && !title.trim())} onClick={() => void perform(save)}>
            {template ? "Сохранить шаблон" : "Сохранить проект"}
          </Button>
          {video && <Button variant="outline" disabled={!ready || busy} onClick={() => void perform(render)}>Экспортировать MP4</Button>}
          {ready && download?.plan === raw && <a className={buttonVariants({ variant: "outline" })} href={download.url} download="balans-video.mp4">Скачать MP4</a>}
        </div>
        {feedback && <p role={failedAsset ? "alert" : "status"}
          className={failedAsset ? "rounded-status bg-error-surface px-2 py-1 text-xs text-error-foreground" : undefined}>{feedback}</p>}
        {failedAsset && <ReselectSource asset={failedAsset} disabled={busy} onReplace={replaceSource} />}
      </section>
      <section className="work-section" aria-label="Параметры сцены">
        <h2>{scene ? layouts[scene.layoutId].title : "Параметры сцены"}</h2>
        {scene && <fieldset className={styles.fields} disabled={busy}>
          <label className={styles.label}>Длительность, кадров<input type="number" min={1} max={1800} value={scene.durationInFrames}
            onChange={(event) => update({ durationInFrames: Math.max(1, Math.min(1800, Number(event.target.value) || 1)) })} /></label>
          {template && <label className={styles.label}>Переход<select value={scene.transition.id} onChange={(event) => {
            const id = event.target.value as keyof typeof transitions;
            update({ transition: id === "cut" ? { id } : { id, durationInFrames: transitions[id].frames } });
          }}>{Object.entries(transitions).map(([id, entry]) => <option key={id} value={id}>{entry.title}</option>)}</select></label>}
          {scene.layoutId === "F02" && <CaptionInputs value={scene.layoutParams} disabled={busy}
            onChange={(layoutParams) => update({ layoutParams })} />}
          {Object.entries(textDefinitions(scene.layoutId)).map(([id, field]) => <label className={styles.label} key={id}>
            {field.label} · {field.required ? "обязательно" : "по желанию"}
            <textarea maxLength={field.max} value={scene.textSlots[id] ?? ""} onChange={(event) =>
              update({ textSlots: { ...scene.textSlots, [id]: event.target.value } })} />
          </label>)}
          {Object.entries(mediaDefinitions(scene.layoutId)).map(([id, field]) => {
            const slot = scene.mediaSlots[id];
            const asset = assets.find((entry) => entry.id === slot.assetId);
            return <fieldset key={id} className={styles.slot}>
              <legend>{field.label} · обязательно</legend>
              <p className="muted">{field.landscape ? "Горизонтальное фото или видео" : "Фото или видео"}</p>
              <p>{asset?.name ?? "Исходник не выбран"}</p>
              <input aria-label={`Загрузить: ${field.label}`} type="file" accept={videoAccept("scenes")} onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void perform(() => upload(id, file));
              }} />
              <MediaPicker userId={userId} accept={videoAccept("scenes")} disabled={busy}
                onChoose={([source]) => void perform(() => upload(id, source.file, source.handle))} />
              <label className={styles.label}>Кадрирование<select value={slot.fit} onChange={(event) => {
                const fit = event.target.value as typeof slot.fit;
                const current = scene.motion[id] ?? "static";
                const next = fit === "contain" && motions[current].needsCover
                  ? (Object.keys(motions) as MotionId[]).find((key) => !motions[key].needsCover && allowed("motion", key, motions[key].version))
                  : current;
                if (!next) return;
                update({ mediaSlots: { ...scene.mediaSlots, [id]: { ...slot, fit } }, motion: { ...scene.motion, [id]: next } });
              }}>{field.fits.map((fit) => <option key={fit} value={fit} disabled={fit === "contain"
                && motions[scene.motion[id] ?? "static"].needsCover && (!template || !(Object.keys(motions) as MotionId[])
                  .some((key) => !motions[key].needsCover && allowed("motion", key, motions[key].version)))}>
                {fit === "cover" ? "Заполнить" : "Вписать"}
              </option>)}</select></label>
              {template && <label className={styles.label}>Движение<select value={scene.motion[id] ?? "static"} onChange={(event) =>
                update({ motion: { ...scene.motion, [id]: event.target.value as MotionId } })}>
                {Object.entries(motions).map(([key, motion]) => <option key={key} value={key}
                  disabled={!allowed("motion", key as MotionId, motion.version) || (motion.needsCover && slot.fit !== "cover")}>
                  {motion.title}
                </option>)}
              </select></label>}
              {(["focusX", "focusY", "scale"] as const).map((key) => <label key={key} className={styles.label}>
                {key === "scale" ? `Масштаб · ${slot.scale}×` : `Фокус ${key.slice(-1)} · ${slot[key]}%`}
                <input type="range" min={key === "scale" ? 1 : 0} max={key === "scale" ? 3 : 100} step={key === "scale" ? .05 : 1}
                  disabled={key === "scale" && field.landscape} value={slot[key]}
                  onChange={(event) => changeMedia(id, { [key]: Number(event.target.value) })} />
              </label>)}
              {asset?.kind === "video" && <label className={styles.label}>Начало клипа, кадры<input type="number" min={0} step={1} value={slot.trimInFrames}
                onChange={(event) => changeMedia(id, { trimInFrames: Math.max(0, Math.trunc(Number(event.target.value) || 0)) })} /></label>}
            </fieldset>;
          })}
        </fieldset>}
      </section>
    </div>
  </>;
}
