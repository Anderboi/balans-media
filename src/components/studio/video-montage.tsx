"use client";

import { parseSrt } from "@remotion/captions";
import { Player, type PlayerRef } from "@remotion/player";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveMontage } from "@/app/studio/montage-actions";
import { Button } from "@/components/ui/button";
import { MaterialsInputs, type MaterialsSlot } from "@/components/studio/materials-inputs";
import { EditorialBrandingInputs, EditorialInputs, editorialAssetFields, SecondsField, setEditorialMedia, type EditorialSlot } from "@/components/studio/editorial-inputs";
import { InteriorInputs, type InteriorSlot } from "@/components/studio/interior-inputs";
import { ReselectSource, SourceRecovery } from "./source-recovery";
import type { SourceProblem } from "@/lib/video/source-recovery";
import { MissingSources, SourcesStatus } from "@/components/studio/missing-sources";
import { MontageThumbnail } from "@/components/studio/montage-thumbnail";
import { EditorSaveStatus } from "@/components/studio/editor-save-status";
import { LocalDraftBanner } from "@/components/studio/local-draft-banner";
import { WorkspaceFolderControl, useWorkspaceFolder } from "@/components/studio/workspace-folder";
import { useEditorAutosave } from "@/components/studio/use-editor-autosave";
import { useTemplateVisibility } from "@/components/studio/use-template-visibility";
import { VideoTimeline } from "@/components/studio/video-timeline";
import type { SlideSource } from "@/lib/carousel-files";
import { contentPath, folderName } from "@/lib/file-layout";
import { MediaDialog } from "@/components/media-library";
import { makeLocalMedia, saveLocalMedia } from "@/lib/media-library";
import { ensurePackageFolders, openRootHandle, openRootFile, resolveMediaRoot, saveRootFile } from "@/lib/media-root";
import { changeSlideOrder } from "@/lib/studio-import";
import { hasVideoPicker, importVideoAssets, pickVideoSources, replaceVideoAsset, restoreVideoAssets, videoAccept, type AssetRole } from "@/lib/video/browser-assets";
import { missingAssets, describeMissingSources, type EditPlan } from "@/lib/video/edit-plan";
import { defaultMaterialsFonts, videoFonts, type VideoFont } from "@/lib/video/fonts";
import { defaultEditorialRhythm, defaultMaterialsV2, editorialBeatCounts, editorialTemplate, editorialV2Template, exportPresets, interiorTemplate, legacyEditorialBranding, materialCaption, materialsV2Bpm, materialsV2Template, minEditorialSceneMs, newEditorialSettings, newInteriorScene, newInteriorSettings, maxInteriorScenes as maxInteriorSceneCount, newMaterialsSettings, sceneFromAsset, videoProjectSchema, type EditorialBeatCount, type EditorialRhythm, type EditorialSettings, type InteriorMedia, type InteriorSettings, type MaterialsSettings, type ProjectScene, type VideoAsset, type VideoProject } from "@/lib/video/model";
import { planEditorialRhythm, type EditorialRhythmScene } from "@/lib/video/editorial-rhythm";
import { platformGuideDisclaimer, safeZoneHints, safeZoneLabels, safeZoneModes, type SafeZoneMode } from "@/lib/video/safe-zones";
import { readLocalDraft, removeLocalDraft, type LocalDraft } from "@/lib/video/local-draft";
import { templateChoiceItems } from "@/lib/video/template-visibility";
import { browserRenderProvider } from "@/video/browser-renderer";
import { ExportDiagnosticError } from "@/video/export-diagnostics";
import { motionTemplates, videoComposition } from "@/video/registry";
import { prepareEditorialTypography } from "@/video/editorial-typography";
import { prepareInteriorTypography } from "@/video/interior-typography";

type FileMap = Record<string, File>;
type PickMode = { role: AssetRole; replace?: string; slot?: MaterialsSlot; sound?: string; editorial?: EditorialSlot; interior?: InteriorSlot };
type Assembly = { project: VideoProject; plan: EditPlan };

const rhythmSeconds = (ms: number) => `${(ms / 1000).toFixed(2).replace(".", ",")} с`;

function formatSyncOffset(value: number) {
  if (value === 0) return "0 мс";
  return `${value > 0 ? "+" : "−"}${Math.abs(value)} мс · ${value < 0 ? "раньше удара" : "позже удара"}`;
}

function describeRhythmScene(scene: EditorialRhythmScene) {
  const beats = scene.corrected ? `${scene.requestedBeats} → ${scene.actualBeats}` : `${scene.actualBeats}`;
  const correction = scene.corrected ? ` · мин. ${rhythmSeconds(scene.minimumMs)}` : "";
  return `${beats} уд. · ${rhythmSeconds(scene.endMs - scene.startMs)}${correction}`;
}

function useFileUrls(files: FileMap) {
  const [resolved, setResolved] = useState<{ input: FileMap; urls: Record<string, string> }>();
  useEffect(() => {
    const urls = Object.fromEntries(Object.entries(files).map(([id, file]) => [id, URL.createObjectURL(file)]));
    let mounted = true;
    queueMicrotask(() => { if (mounted) setResolved({ input: files, urls }); });
    return () => {
      mounted = false;
      Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);
  return resolved?.input === files ? resolved.urls : null;
}

function interiorMediaFields(asset: VideoAsset, media: InteriorMedia): Partial<InteriorMedia> {
  return {
    assetId: asset.id, trimMs: 0, endMs: undefined,
    durationMs: asset.kind === "video"
      ? Math.max(1200, Math.min(media.durationMs, asset.durationMs ?? media.durationMs)) : media.durationMs,
    motion: asset.kind === "video" ? "still" : media.motion,
  };
}

function withoutUnusedAssets(project: VideoProject): VideoProject {
  const used = new Set([...project.scenes.map((scene) => scene.assetId), project.narration?.assetId, project.music?.assetId]);
  used.add(project.materials?.interior);
  used.add(project.materials?.moodboard);
  used.add(project.materials?.version2?.whoosh);
  used.add(project.editorial?.intro.assetId);
  used.add(project.editorial?.board.assetId);
  project.editorial?.items.forEach(({ media }) => used.add(media.assetId));
  used.add(project.interior?.cover.media.assetId);
  project.interior?.scenes.forEach(({ media, second }) => { used.add(media.assetId); used.add(second?.assetId); });
  used.add(project.interior?.outro.media?.assetId);
  project.materials?.samples.forEach(({ assetId, sfx }) => { used.add(assetId); used.add(sfx); });
  return { ...project, assets: project.assets.filter((asset) => used.has(asset.id)) };
}

async function sameFile(a: File, b: File) {
  if (a.name !== b.name || a.size !== b.size || a.lastModified !== b.lastModified) return false;
  const chunkSize = 1024 * 1024;
  for (let offset = 0; offset < a.size; offset += chunkSize) {
    const [left, right] = await Promise.all([
      a.slice(offset, offset + chunkSize).arrayBuffer(),
      b.slice(offset, offset + chunkSize).arrayBuffer(),
    ]);
    const expected = new Uint8Array(right);
    if (new Uint8Array(left).some((byte, index) => byte !== expected[index])) return false;
  }
  return true;
}

export function VideoMontage({ userId, workspaceId, itemId, title, revision, project, outputPath, packageFolder }: {
  userId: string; workspaceId?: string; itemId: string; title: string; revision: number; project: VideoProject; outputPath?: string; packageFolder?: string;
}) {
  const [draft, setDraft] = useState(project);
  const [storedRevision, setRevision] = useState(revision);
  const [saved, setSaved] = useState(project);
  const [output, setOutput] = useState(outputPath);
  const [selected, setSelected] = useState<string | undefined>(project.scenes[0]?.id);
  const [files, setFiles] = useState<FileMap>({});
  const [sourceIssues, setSourceIssues] = useState<Record<string, SourceProblem>>({});
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [restoring, setRestoring] = useState(true);
  const [draftCandidate, setDraftCandidate] = useState<LocalDraft<VideoProject>>();
  const [assembly, setAssembly] = useState<Assembly>();
  const [notice, setNotice] = useState<{ text: string; error?: boolean; details?: string }>();
  const [detailsCopied, setDetailsCopied] = useState(false);
  const [working, setWorking] = useState(false);
  const [failedId, setFailedId] = useState<string>();
  const failedAsset = draft.assets.find(({ id }) => id === failedId);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState<number>();
  const [finished, setFinished] = useState<{ blob: Blob; project: VideoProject }>();
  const [resultPreview, setResultPreview] = useState<string>();
  const [libraryMode, pick] = useState<PickMode>();
  const [plainPicker, setPlainPicker] = useState(false);
  const [materialsSafeZone, setMaterialsSafeZone] = useState(false);
  const [guideMode, setGuideMode] = useState<SafeZoneMode>("off");
  const inputRef = useRef<HTMLInputElement>(null);
  const playerRef = useRef<PlayerRef>(null);
  const pickMode = useRef<PickMode>({ role: "scenes" });
  const pending = useRef(false);
  const abort = useRef<AbortController>(null);
  const previewTimer = useRef<number>(undefined);
  const previewToken = useRef(0);
  const urls = useFileUrls(files);
  const { hidden: hiddenTemplates } = useTemplateVisibility(userId, workspaceId);
  const activeTemplates = Object.keys(motionTemplates).filter((id) => !hiddenTemplates.has(id)).length;
  const templateChoices = templateChoiceItems(Object.entries(motionTemplates).map(([id, item]) => ({ id, title: item.title })),
    hiddenTemplates, draft.motionTemplateId);
  const template = motionTemplates[draft.motionTemplateId];
  const version2 = draft.motionTemplateId === materialsV2Template;
  const editorialV2 = draft.motionTemplateId === editorialV2Template;
  const editorial = draft.motionTemplateId === editorialTemplate || editorialV2 ? draft.editorial : undefined;
  const interior = draft.motionTemplateId === interiorTemplate ? draft.interior ?? newInteriorSettings() : undefined;
  const editorialBranding = editorial ? editorial.outro.branding ?? legacyEditorialBranding : undefined;
  const rhythmSettings = editorial?.music.rhythm ?? defaultEditorialRhythm;
  const rhythmPlan = useMemo(() => {
    if (!editorialV2 || !editorial) return undefined;
    const bpm = editorial.music.rhythm?.bpm ?? defaultEditorialRhythm.bpm;
    return bpm >= 50 && bpm <= 180 ? planEditorialRhythm(editorial, 30).plan : undefined;
  }, [editorial, editorialV2]);
  const musicAsset = draft.music ? draft.assets.find(({ id }) => id === draft.music?.assetId) : undefined;
  const introRhythm = rhythmPlan?.scenes.find(({ type }) => type === "intro");
  const boardRhythm = rhythmPlan?.scenes.find(({ type }) => type === "board");
  const detailRhythms = rhythmPlan?.scenes.filter(({ type }) => type === "detail") ?? [];
  const outroRhythms = rhythmPlan?.scenes.filter(({ type }) => type === "outro") ?? [];
  const musicAvailableMs = musicAsset?.durationMs === null || musicAsset?.durationMs === undefined
    ? undefined : Math.max(0, musicAsset.durationMs - (editorial?.music.startMs ?? 0));
  const musicTooShort = Boolean(rhythmSettings.enabled && rhythmPlan && musicAvailableMs !== undefined
    && rhythmPlan.totalMs > musicAvailableMs);
  const bpmOutOfRange = rhythmSettings.bpm < 50 || rhythmSettings.bpm > 180;
  const firstBeatOut = Boolean(rhythmSettings.enabled && musicAsset && musicAsset.durationMs !== null
    && rhythmSettings.firstBeatMs >= musicAsset.durationMs);
  const shortClips = editorial ? editorial.items.flatMap((item, index) => {
    const asset = draft.assets.find(({ id }) => id === item.media.assetId);
    const scene = detailRhythms[index];
    if (asset?.kind !== "video" || !scene || !rhythmSettings.enabled) return [];
    const availableMs = (item.media.endMs ?? asset.durationMs ?? 0) - item.media.trimMs;
    const neededMs = scene.endMs - scene.startMs;
    return availableMs < neededMs
      ? [`Материал ${index + 1}: клип короче музыкальной сцены на ${rhythmSeconds(neededMs - availableMs)}.`]
      : [];
  }) : [];
  const materials = draft.motionTemplateId === "clay-story" || draft.motionTemplateId === editorialTemplate || editorialV2 ? undefined : draft.materials;
  const settingsV2 = materials?.version2 ?? defaultMaterialsV2;
  const whoosh = draft.assets.find(({ id }) => id === materials?.version2?.whoosh);
  const fonts = materials?.fonts ?? defaultMaterialsFonts;
  const active = draft.scenes.find((scene) => scene.id === selected);
  const activeAsset = draft.assets.find((asset) => asset.id === active?.assetId);
  const missing = assembly && urls && !restoring ? missingAssets(assembly.plan, urls) : [];
  const sourcePlan = useMemo(() => {
    if (assembly?.project === draft) return assembly.plan;
    if (!draft.assets.some(({ id }) => !files[id])) return;
    const parsed = videoProjectSchema.safeParse(draft);
    if (parsed.success) return template.build(parsed.data);
  }, [draft, assembly, files, template]);
  const missingDetails = sourcePlan ? describeMissingSources(sourcePlan, files, draft.assets) : [];
  const recoveryAssets = sourcePlan ? missingDetails : withoutUnusedAssets(draft).assets
    .filter(({ id }) => !files[id]).map((asset) => ({ ...asset, status: "unavailable" as const, references: [], action: "" }));
  const preview = assembly && urls && !restoring && !missing.length && !assembly.plan.issues.some(({ level }) => level === "error") ? assembly.plan : null;
  const draftIdentity = useMemo(() => ({
    userId, workspaceId: workspaceId ?? "personal", kind: "montage" as const, id: itemId,
  }), [itemId, userId, workspaceId]);
  const folder = useWorkspaceFolder(userId);
  const autosave = useEditorAutosave<VideoProject>({
    identity: draftIdentity, value: draft, revision: storedRevision,
    enabled: !restoring && !draftCandidate && !working,
    save: async (next, currentRevision) => {
      const result = await saveMontage(userId, { id: itemId, revision: currentRevision, project: next });
      return "error" in result ? result : { revision: result.revision };
    },
    onRevision: setRevision,
    onSaved: setSaved,
  });

  useEffect(() => {
    let active = true;
    void readLocalDraft<VideoProject>(draftIdentity).then((record) => {
      if (!active || !record) return;
      if (JSON.stringify(record.data) === JSON.stringify(project)) {
        void removeLocalDraft(draftIdentity).catch(() => undefined);
        return;
      }
      setDraftCandidate(record);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [draftIdentity, project]);

  useEffect(() => {
    let live = true;
    void restoreVideoAssets(userId, itemId, project.assets, (issues) => { if (live) setSourceIssues(issues); }).then((found) => {
      if (live) setFiles((current) => ({ ...found, ...current }));
    }).catch(() => undefined).finally(() => {
      if (live) setRestoring(false);
    });
    return () => { live = false; };
  }, [itemId, project.assets, userId]);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => () => { if (resultPreview) URL.revokeObjectURL(resultPreview); }, [resultPreview]);
  useEffect(() => {
    if (saved === draft && progress === undefined) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft, saved, progress]);

  function report(text: string, error = false, details?: string) {
    setNotice({ text, error, details });
    setDetailsCopied(false);
  }

  async function restoreDraft() {
    if (!draftCandidate) return;
    const candidate = draftCandidate;
    setDraft(candidate.data);
    setSelected(candidate.data.scenes[0]?.id);
    setDraftCandidate(undefined);
    if (candidate.data.assets.length) {
      setRestoring(true);
      try {
        const found = await restoreVideoAssets(userId, itemId, candidate.data.assets, setSourceIssues);
        if (Object.keys(found).length) setFiles((current) => ({ ...found, ...current }));
      } finally {
        setRestoring(false);
      }
    }
    report("Локальный черновик восстановлен.");
  }

  function discardDraft() {
    if (!draftCandidate) return;
    const identity = draftIdentity;
    setDraftCandidate(undefined);
    void removeLocalDraft(identity).catch(() => undefined);
    autosave.markCurrentAsSaved();
    report("Оставлена серверная версия проекта.");
  }

  async function perform(task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setWorking(true);
    setNotice(undefined);
    try {
      await task();
    } catch (error) {
      if (error instanceof ExportDiagnosticError) {
        setFailedId(error.diagnostics.failedAssetId);
        report(`${error.message} Монтаж и настройки не изменены.`, true, error.diagnostics.technical);
      } else {
        report(error instanceof Error ? error.message : "Операция не завершилась.", true);
      }
    } finally {
      pending.current = false;
      setWorking(false);
    }
  }

  async function addSources(mode: PickMode, sources: SlideSource[]) {
    if (!sources.length) return;
    if (mode.slot === "samples" && !mode.replace && (materials?.samples.length ?? 0) + sources.length > 7) {
      throw new Error("Выберите до семи фотографий образцов.");
    }
    if (!mode.editorial && !mode.interior && !mode.slot && mode.role === "scenes" && !mode.replace && draft.scenes.length + sources.length > 100) {
      throw new Error("В одном монтаже может быть до 100 сцен.");
    }
    if (!mode.editorial && !mode.interior && !mode.slot && mode.role === "scenes" && !mode.replace && draft.motionTemplateId === interiorTemplate
      && (draft.interior?.scenes.length ?? 0) + sources.length > maxInteriorSceneCount) {
      throw new Error("В Interior Showcase может быть до 20 кадров.");
    }
    let reusable: VideoAsset | undefined;
    if (mode.editorial || (editorial && mode.role === "music")) {
      for (const asset of draft.assets) {
        if (mode.role === "images" && asset.kind !== "image") continue;
        if ((mode.role === "music") !== (asset.kind === "audio")) continue;
        const existing = files[asset.id];
        if (existing && await sameFile(existing, sources[0].file)) { reusable = asset; break; }
      }
    }
    const entries = reusable ? [{ asset: reusable, source: sources[0] }] : await importVideoAssets(userId, itemId, mode.role, sources);
    if (!reusable) setFiles((current) => ({
      ...current, ...Object.fromEntries(entries.map(({ asset, source }) => [asset.id, source.file])),
    }));
    setDraft((current) => {
      const assets = reusable ? current.assets : [...current.assets, ...entries.map(({ asset }) => asset)];
      if (mode.editorial) {
        const settings = current.editorial ?? newEditorialSettings();
        const slot = mode.editorial;
        const media = slot === "intro" || slot === "board" ? settings[slot]
          : settings.items.find(({ id }) => `item:${id}` === slot)?.media;
        if (!media) return current;
        return withoutUnusedAssets({ ...current, assets, editorial: setEditorialMedia(settings, slot, editorialAssetFields(entries[0].asset, media)) });
      }
      if (mode.interior) {
        const settings = current.interior ?? newInteriorSettings();
        const asset = entries[0].asset;
        if (mode.interior === "cover") {
          return withoutUnusedAssets({ ...current, assets, interior: { ...settings, cover: {
            ...settings.cover, enabled: true, media: { ...settings.cover.media, ...interiorMediaFields(asset, settings.cover.media) },
          } } });
        }
        if (mode.interior === "outro") {
          const media = settings.outro.media ?? { ...settings.cover.media, durationMs: 2600 };
          return withoutUnusedAssets({ ...current, assets, interior: { ...settings, outro: {
            ...settings.outro, enabled: true, media: { ...media, ...interiorMediaFields(asset, media) },
          } } });
        }
        const [kind, id] = mode.interior.split(":") as ["scene" | "second", string];
        return withoutUnusedAssets({ ...current, assets, interior: { ...settings,
          scenes: settings.scenes.map((scene) => scene.id !== id ? scene
            : kind === "scene"
              ? { ...scene, media: { ...scene.media, ...interiorMediaFields(asset, scene.media) } }
              : { ...scene, kind: "perspective", second: { ...(scene.second ?? scene.media), ...interiorMediaFields(asset, scene.second ?? scene.media) } }),
        } });
      }
      if (!mode.interior && !mode.editorial && mode.role === "scenes" && !mode.replace && current.motionTemplateId === interiorTemplate) {
        const settings = current.interior ?? newInteriorSettings();
        const scenes = entries.map(({ asset }) => newInteriorScene("space", asset.id));
        return withoutUnusedAssets({ ...current, assets, interior: {
          ...settings, scenes: [...settings.scenes, ...scenes],
          cover: settings.cover.media.assetId ? settings.cover : { ...settings.cover,
            media: { ...settings.cover.media, ...interiorMediaFields(entries[0].asset, settings.cover.media) } },
        } });
      }
      if (mode.role === "sfx") {
        const settings = current.materials ?? newMaterialsSettings();
        const assetId = entries[0].asset.id;
        const updated = mode.sound ? { ...settings, samples: settings.samples.map((sample) =>
          sample.assetId === mode.sound ? { ...sample, sfx: assetId } : sample) }
          : { ...settings, version2: { ...defaultMaterialsV2, ...settings.version2, whoosh: assetId } };
        return withoutUnusedAssets({ ...current, assets, materials: updated });
      }
      if (mode.slot) {
        const settings = current.materials ?? newMaterialsSettings();
        const assetId = entries[0].asset.id;
        if (mode.slot !== "samples") return withoutUnusedAssets({ ...current, assets, materials: { ...settings, [mode.slot]: assetId } });
        const samples = mode.replace ? settings.samples.map((sample) => sample.assetId === mode.replace
          ? { ...sample, assetId, title: materialCaption(sample, current.assets.find((asset) => asset.id === sample.assetId)?.name), customTitle: true }
          : sample) : [...settings.samples, ...entries.map(({ asset }) => ({ assetId: asset.id, title: "" }))];
        return withoutUnusedAssets({ ...current, assets, materials: { ...settings, samples } });
      }
      if (mode.role === "narration" || mode.role === "music") {
        return withoutUnusedAssets({ ...current, assets,
          [mode.role]: { assetId: entries[0].asset.id, gain: current[mode.role]?.gain ?? (mode.role === "music" ? 0.25 : 1) } });
      }
      const scenes = mode.replace
        ? current.scenes.map((scene) => scene.id === mode.replace ? { ...scene, assetId: entries[0].asset.id } : scene)
        : [...current.scenes, ...entries.map(({ asset }) => sceneFromAsset(asset, asset.id))];
      return withoutUnusedAssets({ ...current, assets, scenes });
    });
    if (mode.role === "scenes" && !mode.slot && !mode.editorial && !mode.interior) setSelected(mode.replace ?? entries[0].asset.id);
  }

  function multipleSources(mode: PickMode) {
    return !mode.editorial && !mode.interior && !mode.replace && (mode.slot === "samples" || !mode.slot && mode.role === "scenes");
  }

  function pickComputer(mode: PickMode) {
    pickMode.current = mode;
    const multiple = multipleSources(mode);
    if (plainPicker || !hasVideoPicker()) {
      const input = inputRef.current;
      if (input) {
        input.accept = videoAccept(mode.role);
        input.multiple = multiple;
        input.click();
      }
      return;
    }
    void perform(async () => {
      let sources;
      try {
        sources = await pickVideoSources(mode.role, multiple);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPlainPicker(true);
        throw new Error("Выберите исходники ещё раз через обычное окно браузера.");
      }
      await addSources(mode, sources);
    });
  }

  function changeScene(changes: Partial<ProjectScene>) {
    setDraft((current) => ({ ...current, scenes: current.scenes.map((scene) => scene.id === selected ? { ...scene, ...changes } : scene) }));
  }

  function changeMaterials(value: MaterialsSettings) {
    setDraft((current) => withoutUnusedAssets({ ...current, materials: value }));
  }

  function changeEditorial(value: EditorialSettings) {
    setDraft((current) => withoutUnusedAssets({ ...current, editorial: value }));
  }

  useEffect(() => () => {
    if (previewTimer.current !== undefined) window.clearTimeout(previewTimer.current);
  }, []);

  function changeInterior(value: InteriorSettings) {
    const nextProject = withoutUnusedAssets({ ...draft, interior: value });
    setDraft(nextProject);
    if (restoring || working) return;
    if (previewTimer.current !== undefined) window.clearTimeout(previewTimer.current);
    const token = ++previewToken.current;
    previewTimer.current = window.setTimeout(() => {
      const validation = videoProjectSchema.safeParse(nextProject);
      if (!validation.success) return;
      const plan = template.build(validation.data);
      void prepareInteriorTypography(plan).then((prepared) => {
        if (token === previewToken.current) setAssembly({ project: nextProject, plan: prepared });
      }).catch(() => undefined);
    }, 120);
  }

  function changeRhythm(value: EditorialRhythm) {
    if (!editorial) return;
    changeEditorial({ ...editorial, music: { ...editorial.music, rhythm: value } });
  }

  function changeRhythmBeat(field: keyof EditorialRhythm["beats"], value: EditorialBeatCount) {
    changeRhythm({ ...rhythmSettings, beats: { ...rhythmSettings.beats, [field]: value } });
  }

  function changeSyncOffset(value: number) {
    const clamped = Math.max(-250, Math.min(250, Math.round(value / 10) * 10));
    changeRhythm({ ...rhythmSettings, syncOffsetMs: clamped });
  }

  async function assemble(recovered: FileMap = {}) {
    setNotice(undefined);
    const validation = videoProjectSchema.safeParse(draft);
    if (!validation.success) {
      const field = validation.error.issues[0]?.path.join(" › ");
      report(editorial || interior ? `Проверьте длительность, обрезку и длину текста${field ? ` (${field})` : ""}.`
        : materials ? "Проверьте названия, BPM (50–180) и время первой доли." : "Проверьте настройки сцен и размер проекта.", true);
      return;
    }
    const plan = template.build(validation.data);
    const absent = missingAssets(plan, { ...files, ...recovered });
    if (absent.length) {
      const found = await restoreVideoAssets(userId, itemId, draft.assets.filter(({ id }) => absent.includes(id)), setSourceIssues);
      if (Object.keys(found).length) setFiles((current) => ({ ...found, ...current }));
    }
    setAssembly({ project: draft, plan: interior ? await prepareInteriorTypography(plan) : editorial ? await prepareEditorialTypography(plan) : plan });
  }

  async function persist(next: VideoProject, path?: string) {
    const result = await saveMontage(userId, { id: itemId, revision: storedRevision, project: next, outputPath: path });
    if ("error" in result) throw new Error(result.error);
    setRevision(result.revision);
    setSaved(next);
  }

  async function saveOutput(blob: Blob, snapshot: VideoProject) {
    const root = await folder.ensure();
    if (!root) {
      report("MP4 готов. Скачайте файл или подключите рабочую папку, чтобы сохранить его туда.", false);
      return;
    }
    if (packageFolder) await ensurePackageFolders(root, packageFolder);
    const base = folderName(title, itemId, "video");
    const path = await saveRootFile(root, [...contentPath(packageFolder, "videos"), base], "final.mp4",
      new File([blob], "final.mp4", { type: "video/mp4" }));
    setOutput(path);
    try {
      await persist(snapshot, path);
    } catch (error) {
      throw new Error(`Файл сохранён в ${path}. ${error instanceof Error ? error.message : "Связь с материалом не записана."}`);
    }
    autosave.markCurrentAsSaved();
    report("Готовый MP4 сохранён и привязан к материалу.");
  }

  function replaceSource(asset: VideoAsset, file: File) {
    void perform(async () => {
      const next = await replaceVideoAsset(userId, itemId, asset, file);
      setFiles((current) => ({ ...current, [asset.id]: file }));
      setDraft((current) => ({ ...current, assets: current.assets.map((entry) => entry.id === next.id ? next : entry) }));
      setFailedId(undefined);
      setAssembly(undefined);
      setFinished(undefined);
      report("Файл заменён. Соберите видео повторно. Настройки сцен сохранены.");
    });
  }

  async function render() {
    if (!preview || !urls || assembly?.project !== draft) return;
    const controller = new AbortController();
    abort.current = controller;
    setProgress(0);
    setFailedId(undefined);
    setFinished(undefined);
    let diagnostics: string | undefined;
    try {
      const blob = await browserRenderProvider.render({ plan: preview, assets: draft.assets, files },
        controller.signal, setProgress, (name, details) => {
          setStage(name);
          diagnostics = details;
        });
      if (controller.signal.aborted) { report("Рендер отменён."); return; }
      setFinished({ blob, project: draft });
      report("Экспорт завершён. Скачайте MP4 или сохраните его в рабочую папку.", false, diagnostics);
    } catch (error) {
      if (controller.signal.aborted) report("Рендер отменён.");
      else throw error;
    } finally {
      setProgress(undefined);
      abort.current = null;
    }
  }

  function download(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = folderName(title, itemId, "video") + ".mp4";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return <>
    <div className="material-context">
      <Link href={`/studio/${itemId}`} className="section-link" onNavigate={(event) => {
        if ((saved !== draft || working) && !window.confirm("Вернуться к материалу? Несохранённые изменения могут быть потеряны.")) event.preventDefault();
      }}>← К видеоматериалу</Link>
      <p>{title}</p>
    </div>
    <WorkspaceFolderControl folder={folder} />
    <EditorSaveStatus status={autosave.status} message={autosave.message} />
    {draftCandidate && <LocalDraftBanner savedAt={draftCandidate.savedAt} draftRevision={draftCandidate.revision}
      serverRevision={storedRevision} busy={working} onRestore={restoreDraft} onDiscard={discardDraft} />}
    {recoveryMessage && <p role="status" className="my-2 text-sm">{recoveryMessage}</p>}
    {!restoring && <SourceRecovery userId={userId} itemId={itemId} assets={draft.assets}
      sources={recoveryAssets} onReplace={replaceSource} issues={sourceIssues} disabled={working || !!draftCandidate}
      onRetry={() => void perform(async () => {
        setRecoveryMessage("");
        const absent = draft.assets.filter(({ id }) => !files[id]);
        const found = await restoreVideoAssets(userId, itemId, absent, setSourceIssues);
        setFiles((current) => ({ ...found, ...current }));
        setRecoveryMessage("Проверка завершена. Найдено файлов: " + Object.keys(found).length + ".");
      })}
      onRestore={(found, message) => {
        setFiles((current) => ({ ...found, ...current }));
        setRecoveryMessage(message);
        if (sourcePlan && !missingAssets(sourcePlan, { ...files, ...found }).length) void perform(() => assemble(found));
      }} />}
    {libraryMode && <MediaDialog userId={userId} accept={videoAccept(libraryMode.role)}
      multiple={multipleSources(libraryMode)} close={() => pick(undefined)}
      onComputer={() => pickComputer(libraryMode)}
      onChoose={(sources) => void perform(() => addSources(libraryMode, sources))} />}
    <input ref={inputRef} type="file" hidden onChange={(event) => {
      const sources = Array.from(event.currentTarget.files ?? [], (file) => ({ file }));
      event.currentTarget.value = "";
      void perform(() => addSources(pickMode.current, sources));
    }} />
    <div className="montage-grid">
      <section className="work-section">
        <div className="section-heading"><h2>{materials || editorial || interior ? "Исходники" : "Сцены"}</h2></div>
        {interior ? <InteriorInputs settings={interior} assets={draft.assets} urls={urls} busy={working}
          music={draft.music} musicAsset={musicAsset} update={changeInterior}
          pick={(slot) => pick(slot === "music" ? { role: "music" } : { interior: slot, role: "scenes" })}
          pickMany={() => pick({ role: "scenes" })}
          updateMusic={(music) => setDraft((current) => withoutUnusedAssets({ ...current, music }))} />
          : editorial ? <EditorialInputs settings={editorial} assets={draft.assets} urls={urls} busy={working}
          variant={editorialV2 ? "v2" : "v1"}
          update={changeEditorial} pick={(slot) => pick({ editorial: slot, role: slot === "board" && !editorialV2 ? "images" : "scenes" })} />
          : materials ? <MaterialsInputs value={materials} assets={draft.assets} urls={urls} disabled={working}
          pick={(slot, replace) => pick({ role: slot === "interior" ? "scenes" : "images", slot, replace })}
          version2={version2} pickSound={(sampleId) => pick({ role: "sfx", sound: sampleId })}
          update={changeMaterials} /> : <>
          <Button variant="outline" disabled={working} onClick={() => pick({ role: "scenes" })}>Добавить исходники</Button>
          {draft.scenes.length === 0 && <p className="studio-empty">Выберите клипы или фотографии.</p>}
          <ol className="montage-scenes">
            {draft.scenes.map((scene, index) => {
              const asset = draft.assets.find(({ id }) => id === scene.assetId);
              return <li key={scene.id}>
                <Button variant="ghost" className="montage-scene" aria-pressed={scene.id === selected} disabled={working}
                  onClick={() => setSelected(scene.id)}>
                  <MontageThumbnail src={urls?.[scene.assetId]} kind={asset?.kind} />
                  <span>{index + 1}. {scene.title || asset?.name}{!urls?.[scene.assetId] && <small>Файл недоступен</small>}</span>
                </Button>
                {scene.id === selected && <div className="studio-actions">
                  <Button variant="ghost" aria-label="Выше" disabled={!index || working} onClick={() => setDraft((current) => ({
                    ...current, scenes: changeSlideOrder(current.scenes, index, -1),
                  }))}>↑</Button>
                  <Button variant="ghost" aria-label="Ниже" disabled={index === draft.scenes.length - 1 || working}
                    onClick={() => setDraft((current) => ({ ...current, scenes: changeSlideOrder(current.scenes, index, 1) }))}>↓</Button>
                  <Button variant="ghost" disabled={working} onClick={() => pick({ role: "scenes", replace: scene.id })}>Заменить</Button>
                  <Button variant="ghost" disabled={working} onClick={() => {
                    setDraft((current) => withoutUnusedAssets({ ...current, scenes: current.scenes.filter((entry) => entry.id !== scene.id) }));
                    setSelected(draft.scenes.find((entry) => entry.id !== scene.id)?.id);
                  }}>Убрать из монтажа</Button>
                </div>}
              </li>;
            })}
          </ol>
        </>}
      </section>
      <section className="work-section">
        <div className="section-heading"><h2>Предпросмотр</h2></div>
        {preview && urls && <Player ref={playerRef} component={videoComposition(preview).component} inputProps={{ plan: preview, urls, showSafeZone: materialsSafeZone, safeZone: guideMode }}
          durationInFrames={preview.duration} fps={preview.fps} compositionWidth={preview.width}
          compositionHeight={preview.height} controls loop={Boolean(preview.materialsV2)} className="montage-player"
          style={{ width: `min(100%, ${56 * preview.width / preview.height}vh)` }} />}
        {!assembly && <p className="studio-empty">Соберите монтаж, чтобы увидеть ролик.</p>}
        {assembly && assembly.project !== draft && <p className="muted">Обновите монтаж для предпросмотра новых настроек.</p>}
        <SourcesStatus restoring={restoring} allAvailable={Boolean(preview && assembly?.project === draft)} />
        {!restoring && <MissingSources sources={missingDetails.filter((source) => !draft.assets.some(({ id }) => id === source.id))} />}
        {assembly?.plan.issues.map((issue, index) => <p key={index} className={issue.level === "error" ? "form-error" : "muted"}>{issue.message}</p>)}
        <div className="studio-actions montage-controls">
          <Button disabled={working || restoring} onClick={() => perform(assemble)}>{assembly ? "Обновить монтаж" : "Собрать видео"}</Button>
          <Button variant="outline" disabled={working || autosave.saving || Boolean(draftCandidate) || draft === saved} onClick={() => perform(async () => {
            const ok = await autosave.saveNow();
            if (ok) report("Монтаж сохранён.");
            else report("Не удалось сохранить проект. Изменения остались локально.", true);
          })}>Сохранить проект</Button>
          <Button variant="outline" disabled={working || !preview || assembly?.project !== draft} onClick={() => perform(render)}>Экспортировать MP4</Button>
          {progress !== undefined && <Button variant="ghost" onClick={() => abort.current?.abort()}>Отменить рендер</Button>}
        </div>
        {progress !== undefined && <>
          <p role="status" className="rounded-status bg-info-surface px-2 py-1 text-xs font-medium text-info-foreground">{stage}</p>
          <progress aria-label={stage} value={progress} max={1} />
        </>}
        {notice && <div>
          <p className={notice.details
            ? "rounded-status px-2 py-1 text-xs font-medium break-words " + (notice.error
              ? "bg-error-surface text-error-foreground" : "bg-success-surface text-success-foreground")
            : notice.error ? "form-error" : "muted"} role={notice.error ? "alert" : "status"}>{notice.text}</p>
          {failedAsset && notice.error && <ReselectSource asset={failedAsset} disabled={working} onReplace={replaceSource} />}
          {notice.details && <details className="mt-2">
            <summary className="cursor-pointer text-xs font-medium text-foreground">Технические детали экспорта</summary>
            <textarea readOnly value={notice.details} rows={12} spellCheck={false}
              aria-label="Технические детали экспорта"
              className="mt-1 w-full rounded-control border border-border bg-muted/30 p-2 font-mono text-xs text-foreground" />
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Button variant="ghost" onClick={() => {
                const details = notice.details;
                if (!details || !navigator.clipboard) return;
                void navigator.clipboard.writeText(details)
                  .then(() => setDetailsCopied(true))
                  .catch(() => setDetailsCopied(false));
              }}>{detailsCopied ? "Скопировано" : "Копировать детали"}</Button>
              <span className="text-xs text-muted-foreground">Текст можно выделить и скопировать вручную.</span>
            </div>
          </details>}
        </div>}
        {finished && <div className="studio-actions montage-controls">
          <Button variant="ghost" onClick={() => download(finished.blob)}>Скачать MP4</Button>
          <Button variant="ghost" disabled={working || autosave.saving || finished.project !== draft}
            onClick={() => perform(() => saveOutput(finished.blob, finished.project))}>Сохранить в рабочую папку</Button>
        </div>}
        {output && <div className="montage-result">
          <Button variant="ghost" disabled={working} onClick={() => perform(async () => {
            const root = await resolveMediaRoot(userId, "read");
            if (!root) throw new Error("Восстановите доступ к рабочей папке в настройках.");
            setResultPreview(URL.createObjectURL(await openRootFile(root, output)));
          })}>Открыть сохранённый MP4</Button>
          <Button variant="outline" disabled={working} onClick={() => perform(async () => {
            const root = await resolveMediaRoot(userId, "read");
            if (!root) throw new Error("Восстановите доступ к рабочей папке в настройках.");
            const handle = await openRootHandle(root, output);
            await saveLocalMedia([makeLocalMedia(userId, { handle, file: await handle.getFile() }, true, title)]);
            report("Видео добавлено в раздел «Готовые» медиатеки.");
          })}>В медиатеку</Button>
          {resultPreview && <video controls src={resultPreview} className="montage-player" />}
        </div>}
      </section>
      <section className="work-section">
        <div className="section-heading"><h2>Параметры</h2></div>
        <fieldset disabled={working} className="idea-form montage-settings">
          <label htmlFor="motion-template">Шаблон монтажа</label>
          <select id="motion-template" value={draft.motionTemplateId} onChange={(event) => {
            const motionTemplateId = event.target.value as VideoProject["motionTemplateId"];
            const next = motionTemplates[motionTemplateId];
            const formats: readonly VideoProject["preset"][] = next.formats;
            setDraft((value) => ({
              ...value, motionTemplateId, motionTemplateVersion: next.version,
              videoTemplateId: next.defaults.videoTemplateId, preset: formats.includes(value.preset) ? value.preset : "vertical",
              materials: value.materials ?? next.defaults.materials,
              editorial: value.editorial ?? next.defaults.editorial,
              interior: value.interior ?? next.defaults.interior,
              title: motionTemplateId !== "clay-story" && motionTemplateId !== editorialTemplate && motionTemplateId !== editorialV2Template && motionTemplateId !== interiorTemplate && (
                value.title === motionTemplates[value.motionTemplateId].defaults.title || !value.materials && value.title === title
              ) ? next.defaults.title : value.title,
            }));
            setAssembly(undefined);
          }}>{templateChoices.map((item) => <option key={item.id} value={item.id}>{item.title}{hiddenTemplates.has(item.id) ? " · скрыт" : ""}</option>)}</select>
          {activeTemplates > 0 && hiddenTemplates.size > 0 && <p className="muted">Доступно {activeTemplates} из {Object.keys(motionTemplates).length} шаблонов.
            {" "}<Link href="/studio/templates">Изменить видимость</Link></p>}
          {activeTemplates === 0 && <p className="studio-empty">Все шаблоны скрыты. <Link href="/studio/templates">Управление шаблонами</Link></p>}
          {activeTemplates > 0 && hiddenTemplates.has(draft.motionTemplateId) && <p className="muted">
            Текущий шаблон скрыт, но проект продолжает работать. <Link href="/studio/templates">Управление шаблонами</Link>
          </p>}
          <label htmlFor="motion-preset">Формат MP4</label>
          <select id="motion-preset" value={draft.preset} onChange={(event) => setDraft({ ...draft, preset: event.target.value as VideoProject["preset"] })}>
            {template.formats.map((key) => <option key={key} value={key}>{exportPresets[key].label}{key === "vertical" && materials ? " · 30 FPS" : ""}</option>)}
          </select>
          {(editorialV2 || interior) && <>
            <label htmlFor="safe-zone-mode">Безопасные зоны платформ</label>
            <select id="safe-zone-mode" value={guideMode} onChange={(event) => setGuideMode(event.target.value as SafeZoneMode)}>
              {safeZoneModes.map((mode) => <option key={mode} value={mode}>{safeZoneLabels[mode]}</option>)}
            </select>
            <p className="muted">{safeZoneHints[guideMode]}</p>
            {(guideMode === "instagram" || guideMode === "tiktok") && <p className="muted">{platformGuideDisclaimer}</p>}
          </>}
          {materials && <>
            <label htmlFor="motion-title">Надпись в начале</label>
            <textarea id="motion-title" rows={2} value={draft.title} maxLength={160} placeholder="Из чего собрана эта гостиная"
              style={{ fontFamily: `"${videoFonts[fonts.intro].family}"` }}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            {(["intro", "labels"] as const).map((role) => <div key={role} className="montage-caption-field">
              <label htmlFor={`material-font-${role}`}>{role === "intro" ? "Шрифт вступления" : "Шрифт подписей материалов"}</label>
              <select id={`material-font-${role}`} value={fonts[role]} style={{ fontFamily: `"${videoFonts[fonts[role]].family}"` }}
                onChange={(event) => changeMaterials({ ...materials, fonts: { ...fonts, [role]: event.target.value as VideoFont } })}>
                {Object.entries(videoFonts).map(([id, font]) => <option key={id} value={id}>{font.label}</option>)}
              </select>
            </div>)}
            {version2 ? <p className="muted">Темп монтажа — {materialsV2Bpm} BPM. Для склеек по долям используйте трек с таким темпом.</p> : <>
            <label htmlFor="material-bpm">Темп музыки, BPM</label>
            <input id="material-bpm" type="number" min="50" max="180" step="1" value={materials.bpm || ""}
              onChange={(event) => changeMaterials({ ...materials, bpm: event.target.valueAsNumber || 0 })} /></>}
            {draft.music && <>
              <label htmlFor="material-first-beat">Первая доля в файле, с</label>
              <input id="material-first-beat" type="number" min="0" max="86400" step="0.01" value={materials.firstBeatMs / 1000}
                onChange={(event) => changeMaterials({ ...materials, firstBeatMs: Math.round(event.target.valueAsNumber * 1000) || 0 })} />
            </>}
            {version2 ? <>
              <label htmlFor="material-mode">Показ материалов</label>
              <select id="material-mode" value={settingsV2.mode} onChange={(event) => changeMaterials({
                ...materials, version2: { ...settingsV2, mode: event.target.value === "swatch-only" ? "swatch-only" : "matchcut" },
              })}>
                <option value="matchcut">Зум из интерьера к образцу</option>
                <option value="swatch-only">Только образцы</option>
              </select>
              <label htmlFor="material-cta">Призыв на карточке</label>
              <input id="material-cta" value={settingsV2.cta} maxLength={80} onChange={(event) => changeMaterials({
                ...materials, version2: { ...settingsV2, cta: event.target.value },
              })} />
              <label className="montage-check"><input type="checkbox" checked={materialsSafeZone}
                onChange={(event) => setMaterialsSafeZone(event.target.checked)} /> Безопасная зона в предпросмотре</label>
              <div className="montage-audio">
                <Button variant="outline" onClick={() => pick({ role: "sfx" })}>{whoosh ? "Заменить звук перехода" : "Добавить звук перехода"}</Button>
                {whoosh && <>
                  <p className="muted">{whoosh.name}</p>
                  <Button variant="ghost" onClick={() => changeMaterials({ ...materials, version2: { ...settingsV2, whoosh: undefined } })}>Убрать звук перехода</Button>
                </>}
              </div>
            </> : <>
            <label htmlFor="material-tone">Цвет подписей</label>
            <select id="material-tone" value={materials.tone}
              onChange={(event) => changeMaterials({ ...materials, tone: event.target.value === "dark" ? "dark" : "light" })}>
              <option value="light">Светлый</option><option value="dark">Графитовый</option>
            </select>
            <label htmlFor="material-finale">Финальный кадр</label>
            <select id="material-finale" value={materials.finale}
              onChange={(event) => changeMaterials({ ...materials, finale: event.target.value as MaterialsSettings["finale"] })}>
              <option value="none">Без финального кадра</option><option value="interior">Интерьер</option><option value="moodboard">Мудборд</option>
            </select>
            </>}
          </>}
          {!materials && !interior && <>
            <label htmlFor="motion-title">Заголовок</label>
            <input id="motion-title" value={draft.title} maxLength={160} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          </>}
          {editorial && <>
            <label htmlFor="editorial-subtitle">Подзаголовок обложки</label>
            <textarea id="editorial-subtitle" rows={2} maxLength={160} value={editorial.subtitle}
              onChange={(event) => changeEditorial({ ...editorial, subtitle: event.target.value })} />
            <fieldset className="idea-form montage-scene-settings">
              <legend>Финал</legend>
              <label htmlFor="editorial-outro-title">Заголовок финала</label>
              <input id="editorial-outro-title" maxLength={100} value={editorial.outro.title}
                onChange={(event) => changeEditorial({ ...editorial, outro: { ...editorial.outro, title: event.target.value } })} />
              {!editorialV2 && <>
                <label htmlFor="editorial-cta">Призыв</label>
                <textarea id="editorial-cta" rows={2} maxLength={160} value={editorial.outro.cta}
                  onChange={(event) => changeEditorial({ ...editorial, outro: { ...editorial.outro, cta: event.target.value } })} />
              </>}
              <SecondsField label="Длительность финала, с" value={editorial.outro.durationMs} min={minEditorialSceneMs} max={60_000}
                onChange={(value) => changeEditorial({ ...editorial, outro: { ...editorial.outro, durationMs: value ?? 0 } })} />
              {editorialV2 && <p className="muted">Минимальная длительность рассчитывается по количеству материалов; длинные названия автоматически делят финал на две карточки.</p>}
              {editorialV2 && editorial && editorialBranding && <fieldset className="idea-form montage-scene-settings">
                <legend>Брендинг финала</legend>
                <EditorialBrandingInputs branding={editorialBranding}
                  onChange={(branding) => changeEditorial({ ...editorial, outro: { ...editorial.outro, branding } })} />
              </fieldset>}
              {editorial.items.length > 0 && <ol>{editorial.items.map(({ id, name }, index) =>
                <li key={id}>{name || `Материал ${index + 1}`}</li>)}</ol>}
            </fieldset>
          </>}
          {editorialV2 && editorial && <fieldset className="idea-form montage-scene-settings">
            <legend>Музыка и ритм</legend>
            <p className="muted">Файл: {musicAsset?.name ?? "не выбран"}</p>
            <label className="montage-check"><input type="checkbox" checked={rhythmSettings.enabled}
              onChange={(event) => changeRhythm({ ...rhythmSettings, enabled: event.target.checked })} />
              Синхронизировать сцены с музыкой</label>
            <p className="muted">В синхронизированном режиме сцены меняются прямой склейкой: изображение появляется на ударе, без wipe-анимации. Смещение ниже уточняет границу.</p>
            <label className="montage-caption-field">Темп, BPM
              <input type="number" min="50" max="180" step="0.1" value={rhythmSettings.bpm}
                onChange={(event) => {
                  const value = event.target.valueAsNumber;
                  if (Number.isFinite(value)) changeRhythm({ ...rhythmSettings, bpm: Math.round(value * 10) / 10 });
                }} />
            </label>
            {bpmOutOfRange && <p className="form-error">BPM должен быть от 50 до 180.</p>}
            {rhythmPlan && <p className="muted">Один удар — {rhythmPlan.beatDurationMs.toFixed(1).replace(".", ",")} мс.</p>}
            <SecondsField label="Первая доля в файле, с" value={rhythmSettings.firstBeatMs} min={0}
              max={musicAsset?.durationMs ?? undefined}
              onChange={(value) => changeRhythm({ ...rhythmSettings, firstBeatMs: value ?? 0 })} />
            <label className="montage-caption-field">Смещение склейки · {formatSyncOffset(rhythmSettings.syncOffsetMs)}
              <input type="range" min="-250" max="250" step="10" value={rhythmSettings.syncOffsetMs}
                onChange={(event) => changeSyncOffset(event.target.valueAsNumber)} />
            </label>
            <div className="studio-actions">
              <Button variant="ghost" onClick={() => changeSyncOffset(rhythmSettings.syncOffsetMs - 10)}>−10 мс</Button>
              <Button variant="ghost" onClick={() => changeSyncOffset(rhythmSettings.syncOffsetMs + 10)}>+10 мс</Button>
              <Button variant="ghost" onClick={() => changeSyncOffset(0)}>Сбросить</Button>
            </div>
            <p className="muted">Отрицательное значение — смена кадра раньше удара, положительное — позже. Смещение применяется к границам сцен.</p>
            <label className="montage-caption-field">
              Intro{rhythmSettings.enabled && introRhythm ? ` · ${describeRhythmScene(introRhythm)}` : ""}
              <select value={rhythmSettings.beats.intro} disabled={bpmOutOfRange}
                onChange={(event) => changeRhythmBeat("intro", Number(event.target.value) as EditorialBeatCount)}>
                {editorialBeatCounts.map((beats) => <option key={beats} value={beats}>{beats} уд.</option>)}
              </select>
            </label>
            <label className="montage-caption-field">
              Material Board{rhythmSettings.enabled && boardRhythm ? ` · ${describeRhythmScene(boardRhythm)}` : ""}
              <select value={rhythmSettings.beats.board} disabled={bpmOutOfRange}
                onChange={(event) => changeRhythmBeat("board", Number(event.target.value) as EditorialBeatCount)}>
                {editorialBeatCounts.map((beats) => <option key={beats} value={beats}>{beats} уд.</option>)}
              </select>
            </label>
            <label className="montage-caption-field">
              Material Detail{rhythmSettings.enabled && detailRhythms[0] ? ` · ${describeRhythmScene(detailRhythms[0])}` : ""}
              <select value={rhythmSettings.beats.detail} disabled={bpmOutOfRange}
                onChange={(event) => changeRhythmBeat("detail", Number(event.target.value) as EditorialBeatCount)}>
                {editorialBeatCounts.map((beats) => <option key={beats} value={beats}>{beats} уд.</option>)}
              </select>
            </label>
            <p className="muted">Секунды отдельного материала сохраняются для режима без синхронизации; при включённой синхронизации используется общий ритм Material Detail.</p>
            <label className="montage-caption-field">
              Outro{rhythmSettings.enabled && outroRhythms[0]
                ? ` · ${describeRhythmScene(outroRhythms[0])}${outroRhythms.length > 1 ? ` × ${outroRhythms.length}` : ""}`
                : ""}
              <select value={rhythmSettings.beats.outro} disabled={bpmOutOfRange}
                onChange={(event) => changeRhythmBeat("outro", Number(event.target.value) as EditorialBeatCount)}>
                {editorialBeatCounts.map((beats) => <option key={beats} value={beats}>{beats} уд.</option>)}
              </select>
            </label>
            {rhythmSettings.enabled && rhythmPlan && <>
              <p className="muted">Первая доля в ролике: {rhythmSeconds(rhythmPlan.leadInMs)} · всего {rhythmPlan.totalBeats} ударов.</p>
              <p className="muted">Смещение: {formatSyncOffset(rhythmPlan.syncOffsetMs)}</p>
              <p className="muted">Intro: {introRhythm ? describeRhythmScene(introRhythm) : "—"}</p>
              <p className="muted">Board: {boardRhythm ? describeRhythmScene(boardRhythm) : "—"}</p>
              <p className="muted">Material Detail: {detailRhythms.length} × {detailRhythms[0] ? describeRhythmScene(detailRhythms[0]) : "—"}</p>
              {outroRhythms.map((scene) => <p key={scene.label} className="muted">{scene.label}: {describeRhythmScene(scene)}</p>)}
              <p><strong>Итого: {rhythmSeconds(rhythmPlan.totalMs)} · {rhythmPlan.totalFrames} кадров</strong></p>
            </>}
            {rhythmSettings.enabled && !draft.music && <p className="form-error">Музыка не выбрана — синхронизация не применяется.</p>}
            {firstBeatOut && <p className="form-error">Первая доля выходит за пределы музыкального файла.</p>}
            {musicTooShort && <p className="muted">Музыка короче ролика на {rhythmSeconds((rhythmPlan?.totalMs ?? 0) - (musicAvailableMs ?? 0))}; склейки останутся по сетке.</p>}
            {shortClips.map((warning) => <p key={warning} className="form-error">{warning}</p>)}
          </fieldset>}
          {!editorial && !interior && (!materials || version2 || materials.finale !== "none") && <>
            <label htmlFor="motion-outro">{version2 ? "Подпись студии на карточке" : materials ? "Название проекта в финале" : "Финальная заставка"}</label>
            <input id="motion-outro" value={draft.outro} maxLength={180} onChange={(event) => setDraft({ ...draft, outro: event.target.value })} />
          </>}
          {!materials && !editorial && !interior && active && <fieldset className="idea-form montage-scene-settings">
            <legend>Выбранная сцена</legend>
            <label htmlFor="scene-title">Титр сцены</label>
            <input id="scene-title" value={active.title} maxLength={180} onChange={(event) => changeScene({ title: event.target.value })} />
            <label htmlFor="scene-length">Длительность, с</label>
            <input id="scene-length" type="number" min="0.1" max="180" step="0.1" value={active.durationMs / 1000}
              onChange={(event) => changeScene({ durationMs: Math.round(event.target.valueAsNumber * 1000) || 0 })} />
            {activeAsset?.kind === "video" && <>
              <label htmlFor="scene-trim">Начало клипа, с</label>
              <input id="scene-trim" type="number" min="0" step="0.1" value={active.trimMs / 1000}
                onChange={(event) => changeScene({ trimMs: Math.round(event.target.valueAsNumber * 1000) || 0 })} />
              <label htmlFor="scene-length-mode">Если клип короче сцены</label>
              <select id="scene-length-mode" value={active.lengthMode} onChange={(event) => changeScene({ lengthMode: event.target.value as ProjectScene["lengthMode"] })}>
                <option value="trim">Сократить сцену</option><option value="loop">Повторить клип</option>
              </select>
            </>}
            <label htmlFor="scene-fit">Кадрирование</label>
            <select id="scene-fit" value={active.fit} onChange={(event) => changeScene({ fit: event.target.value as ProjectScene["fit"] })}>
              <option value="cover">Заполнить кадр</option><option value="contain">Показать целиком</option>
            </select>
            <label htmlFor="scene-x">Точка фокуса по горизонтали</label>
            <input id="scene-x" type="range" min="0" max="100" value={active.focusX} onChange={(event) => changeScene({ focusX: event.target.valueAsNumber })} />
            <label htmlFor="scene-y">Точка фокуса по вертикали</label>
            <input id="scene-y" type="range" min="0" max="100" value={active.focusY} onChange={(event) => changeScene({ focusY: event.target.valueAsNumber })} />
            <label htmlFor="scene-transition">Переход к сцене</label>
            <select id="scene-transition" value={active.transition} onChange={(event) => changeScene({ transition: event.target.value as ProjectScene["transition"] })}>
              <option value="cut">Склейка</option><option value="fade">Растворение</option>
            </select>
            {activeAsset?.kind === "image" && <label className="montage-check">
              <input type="checkbox" checked={active.zoom} onChange={(event) => changeScene({ zoom: event.target.checked })} /> Плавное приближение
            </label>}
            {activeAsset && <Button variant="ghost" onClick={() => changeScene(sceneFromAsset(activeAsset, active.id))}>Сбросить настройки сцены</Button>}
          </fieldset>}
          {(["narration", "music"] as const).map((role) => {
            if ((version2 || editorial || interior) && role === "narration") return null;
            if (interior) return null;
            const track = draft[role];
            const name = role === "narration" ? "Озвучка" : "Музыка";
            return <div className="montage-audio" key={role}>
              <Button variant="outline" onClick={() => pick({ role })}>{name} · {track ? "заменить" : "добавить"}</Button>
              {track && <>
                <p className="muted">{draft.assets.find(({ id }) => id === track.assetId)?.name}</p>
                <label htmlFor={`volume-${role}`}>Громкость · {name.toLowerCase()}</label>
                <input id={`volume-${role}`} type="range" min="0" max="1" step="0.05" value={track.gain}
                  onChange={(event) => setDraft({ ...draft, [role]: { ...track, gain: event.target.valueAsNumber } })} />
                {editorial && ([["startMs", "Начало музыки, с"], ["fadeInMs", "Нарастание, с"], ["fadeOutMs", "Затухание, с"]] as const)
                  .map(([field, label]) => <SecondsField key={field} label={label} value={editorial.music[field]}
                    max={field === "startMs" ? draft.assets.find(({ id }) => id === track.assetId)?.durationMs ?? undefined : 60_000}
                    onChange={(value) => changeEditorial({ ...editorial, music: { ...editorial.music, [field]: value ?? 0 } })} />)}
                <Button variant="ghost" onClick={() => setDraft(withoutUnusedAssets({ ...draft, [role]: null }))}>Убрать дорожку</Button>
              </>}
            </div>;
          })}
          {!version2 && !editorial && !interior && <><label htmlFor="motion-captions">Субтитры SRT {draft.captions.length ? `(${draft.captions.length})` : ""}</label>
          <input id="motion-captions" type="file" accept=".srt" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            void perform(async () => {
              if (file.size > 128000) throw new Error("Выберите SRT до 128 КБ.");
              const { captions } = parseSrt({ input: await file.text(), strict: true });
              if (!captions.length) throw new Error("В SRT нет субтитров с временными метками.");
              setDraft((current) => ({ ...current, captions: captions.map(({ text, startMs, endMs }) => ({ text, startMs, endMs })) }));
            });
          }} />
          {draft.captions.length > 0 && <Button variant="ghost" onClick={() => setDraft({ ...draft, captions: [] })}>Убрать субтитры</Button>}
          </>}
        </fieldset>
      </section>
    </div>
    {assembly && <VideoTimeline plan={assembly.plan} onSeek={(frame) => playerRef.current?.seekTo(frame)} />}
  </>;
}
