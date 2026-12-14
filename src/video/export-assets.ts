import { planAssetIds, type EditPlan } from "../lib/video/edit-plan.ts";
import type { VideoAsset } from "../lib/video/model.ts";

export type ExportInput = {
  plan: EditPlan;
  assets: readonly VideoAsset[];
  files: Readonly<Record<string, File>>;
  // Packaged Motion Lab examples only. Preview URLs never enter this API.
  examples?: Readonly<Record<string, string>>;
};

type Result = "pending" | "ok" | "failed";
export type AssetCheck = {
  assetId: string;
  name: string;
  kind: VideoAsset["kind"];
  mime: string;
  source: "local" | "example" | "missing";
  scenes: { id: string; name: string }[];
  availability: Result;
  decode: Result;
  failed?: boolean;
};

export function snapshotExport(input: ExportInput) {
  const plan = structuredClone(input.plan);
  const files = { ...input.files };
  const examples = { ...input.examples };
  const metadata = new Map(input.assets.map((asset) => [asset.id, asset]));
  const checks = planAssetIds(plan).map((assetId): AssetCheck => {
    const asset = metadata.get(assetId);
    const file = files[assetId];
    const scenes = plan.scenes.flatMap((scene, index) =>
      scene.assetId === assetId || scene.secondary?.assetId === assetId
        ? [{ id: scene.id, name: scene.label || scene.title || "Сцена " + (index + 1) }] : []);
    plan.universal?.forEach((scene, index) => {
      for (const [slot, media] of Object.entries(scene.mediaSlots)) {
        if (media.assetId === assetId) scenes.push({ id: scene.id, name: `Сцена ${index + 1} · ${scene.layoutId} · ${slot}` });
      }
    });
    for (const track of plan.audio) {
      if (track.assetId === assetId) scenes.push({ id: track.role, name: track.label || "Аудио · " + track.role });
    }
    return {
      assetId, scenes, name: file?.name || asset?.name || "Исходник",
      kind: asset?.kind ?? "image", mime: file?.type || "unknown",
      source: file ? "local" : examples[assetId] ? "example" : "missing",
      availability: "pending", decode: "pending",
    };
  });
  return { plan, files, examples, checks };
}

type Snapshot = ReturnType<typeof snapshotExport>;

async function readSource(snapshot: Snapshot, id: string, signal: AbortSignal) {
  const file = snapshot.files[id];
  if (file) {
    // A File can still point at a changed or removed file on disk. Read it
    // completely into browser-managed Blob storage before handing it to Remotion.
    const stream = file.stream().pipeThrough(new TransformStream(), { signal });
    return new Response(stream, { headers: { "Content-Type": file.type } }).blob();
  }
  const path = snapshot.examples[id];
  if (!path) throw new Error("Missing file");
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error("Missing example");
  return response.blob();
}

async function probeMedia(url: string, kind: AssetCheck["kind"], signal: AbortSignal) {
  const element = kind === "image" ? new Image() : document.createElement(kind);
  const timeout = AbortSignal.timeout(30000);
  const stop = AbortSignal.any([signal, timeout]);
  try {
    await new Promise<void>((resolve, reject) => {
      function done(valid: boolean) {
        if (valid) resolve();
        else reject(new Error("Decode failed"));
      }
      stop.onabort = () => done(false);
      element.onerror = () => done(false);
      if (element instanceof HTMLImageElement) {
        element.src = url;
        void element.decode().then(() => done(element.naturalWidth > 0), () => done(false));
      } else {
        element.onloadeddata = () => done(Number.isFinite(element.duration) && element.duration > 0
          && (!(element instanceof HTMLVideoElement) || element.videoWidth > 0));
        element.preload = "auto";
        element.src = url;
      }
    });
  } finally {
    stop.onabort = null;
    element.onerror = null;
    element.removeAttribute("src");
    if (element instanceof HTMLMediaElement) {
      element.onloadeddata = null;
      element.load();
    }
  }
}

function failure(check: AssetCheck) {
  check.failed = true;
  const reason = check.availability === "failed" ? "Файл недоступен" : "Не удалось прочитать файл";
  const action = check.source === "example" ? "Обновите страницу" : "Выберите исправный файл того же типа повторно";
  const scene = check.scenes[0]?.name ?? "Общий план";
  return new Error(`${reason} «${check.name}» (${scene}). ${action}`);
}

// Each invocation owns its URLs until the encoder AND getBlob() settle.
export async function withExportAssets<T>(
  snapshot: Snapshot, signal: AbortSignal, render: (urls: Record<string, string>) => Promise<T>,
  probe = probeMedia,
): Promise<T> {
  const urls: Record<string, string> = {};
  try {
    for (const check of snapshot.checks) {
      signal.throwIfAborted();
      try {
        const blob = await readSource(snapshot, check.assetId, signal);
        if (!blob.size) throw new Error("Empty file");
        signal.throwIfAborted();
        check.mime = blob.type || check.mime;
        const url = URL.createObjectURL(blob);
        urls[check.assetId] = url;
        check.availability = "ok";
        await probe(url, check.kind, signal);
        check.decode = "ok";
      } catch {
        signal.throwIfAborted();
        if (check.availability === "ok") check.decode = "failed";
        else check.availability = "failed";
        throw failure(check);
      }
    }
    signal.throwIfAborted();
    return await render(urls);
  } catch (error) {
    signal.throwIfAborted();
    const failed = error instanceof Error && snapshot.checks.find(({ assetId }) =>
      urls[assetId] && error.message.includes(urls[assetId]));
    if (failed) throw failure(failed);
    throw error;
  } finally {
    Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
  }
}
