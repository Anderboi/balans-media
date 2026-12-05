import type { EditAudio, EditScene, PlanIssue } from "./edit-plan.ts";
import { defaultMaterialsV2, defaultRoomFocus, materialCaption, roomZoomLimit, type RoomFocus, type VideoAsset, type VideoProject } from "./model.ts";

export const materialsV2Timing = { hook: 36, reveal: 36, sample: 36, card: 72, loop: 18, cut: 9, dissolve: 6 } as const;
export const materialsSafeZone = { left: 108, top: 250, width: 864, height: 1100 } as const;

export type MaterialsV2Plan = {
  mode: "matchcut" | "swatch-only"; cta: string; studio: string;
  samples: { id: string; name: string; use: string; focus: RoomFocus; cutout: boolean }[];
};

export function buildMaterialsV2(project: VideoProject, issues: PlanIssue[]) {
  const settings = project.materials;
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const room = assets.get(settings?.interior ?? "");
  const moodboard = assets.get(settings?.moodboard ?? "");
  const samples = (settings?.samples ?? []).map((sample) => ({ ...sample, asset: assets.get(sample.assetId) }));
  const timing = materialsV2Timing;
  const scenes: EditScene[] = [];
  const effects: EditAudio[] = [];
  if (!room || room.kind === "audio" || (room.kind === "video" && (room.durationMs ?? 0) < 34)) {
    issues.push({ level: "error", message: "Добавьте фото интерьера или читаемый клип." });
  }
  if (moodboard?.kind !== "image") issues.push({ level: "error", message: "Добавьте фото мудборда." });
  if (samples.length < 5 || samples.some(({ asset }) => asset?.kind !== "image")) {
    issues.push({ level: "error", message: "Добавьте от пяти до семи фотографий образцов." });
  }
  if (issues.length || !room || !moodboard) return { scenes, effects, hookUntil: 0 };

  const { mode, cta, whoosh } = settings?.version2 ?? { ...defaultMaterialsV2, whoosh: undefined };
  const detailZoom = roomZoomLimit(room.dimensions);
  const musicGain = project.music?.gain ?? 0.4;
  const startSamples = timing.hook + timing.reveal;
  const startCard = startSamples + samples.length * timing.sample;

  function add(asset: VideoAsset, id: string, label: string, from: number, duration: number, extra?: Partial<EditScene>) {
    scenes.push({
      id, label, from, duration, title: "", assetId: asset.id, kind: asset.kind === "video" ? "video" : "image",
      mediaFrames: asset.kind === "video" ? Math.min(duration, Math.floor((asset.durationMs ?? 0) * 30 / 1000)) : duration,
      trim: 0, overlap: 0, fit: "cover", focusX: 50, focusY: 50, zoom: false, loop: false, ...extra,
    });
  }

  function effect(id: string | undefined, label: string, from: number) {
    if (!id) return;
    const track = assets.get(id);
    if (track?.kind !== "audio" || !track.durationMs) {
      issues.push({ level: "error", message: `Звук «${label}» недоступен. Замените его или уберите.` });
      return;
    }
    const duration = Math.min(15, Math.max(1, Math.round(track.durationMs * 30 / 1000)));
    effects.push({ assetId: id, role: "sfx", label, from, duration, gain: musicGain * 10 ** (-9 / 20), fade: 2, fadeIn: 0 });
  }

  add(room, "v2-hook", "Интерьер", 0, timing.hook);
  add(moodboard, "v2-reveal", "Раскрытие мудборда", timing.hook, timing.reveal, { overlap: 12 });
  const plannedSamples = samples.map((sample, index) => {
    const asset = sample.asset!;
    const name = materialCaption(sample, asset.name).trim() || `Материал ${index + 1}`;
    const use = sample.use?.trim() ?? "";
    const from = startSamples + index * timing.sample;
    const id = `sample-${index}`;
    const focus = sample.roomFocus ?? defaultRoomFocus;
    add(asset, id, name, from, timing.sample, {
      title: use ? `${name} — ${use}` : name,
      overlap: mode === "matchcut" ? timing.dissolve : 0,
      transitionFrom: from + timing.cut,
    });
    effect(sample.sfx, name, from + timing.cut);
    return { id, name, use, focus: { ...focus, zoom: Math.min(focus.zoom, detailZoom) }, cutout: sample.cutout ?? false };
  });
  add(moodboard, "v2-card", "Палитра", startCard, timing.card, { title: cta.trim() });
  add(room, "v2-loop", "Возврат к первому кадру", startCard + timing.card, timing.loop, { overlap: timing.loop });
  effect(whoosh, "Переход к мудборду", timing.hook);
  effect(whoosh, "Переход к палитре", startCard);
  const materialsV2: MaterialsV2Plan = { mode, cta: cta.trim(), studio: project.outro.trim(), samples: plannedSamples };
  return { scenes, effects: effects.sort((a, b) => a.from - b.from), materialsV2, hookUntil: timing.hook };
}
