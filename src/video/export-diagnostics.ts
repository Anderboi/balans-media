import type { CanRenderIssue, CanRenderMediaOnWebResult } from "@remotion/web-renderer";
import type { AssetCheck } from "./export-assets.ts";
import type { EditPlan } from "../lib/video/edit-plan.ts";
import { editorialTemplate, interiorTemplate } from "../lib/video/model.ts";

export type ExportEnvironment = {
  secureContext: boolean;
  videoEncoder: boolean;
  audioEncoder: boolean;
  userAgent?: string;
};

export type ExportBitrate = {
  videoBitrate?: number;
  audioBitrate?: number;
  sampleRate: number;
};

export type CanRenderCheck = Pick<
  CanRenderMediaOnWebResult,
  "canRender" | "issues" | "resolvedVideoCodec" | "resolvedAudioCodec" | "resolvedOutputTarget"
>;

export type ExportDiagnosticStatus = "ok" | "warning" | "error" | "skipped";

export type ExportDiagnosticCheck = {
  id: string;
  label: string;
  status: ExportDiagnosticStatus;
  detail: string;
};

export type ExportDiagnostics = {
  ok: boolean;
  summary: string;
  checks: ExportDiagnosticCheck[];
  technical: string;
  failedAssetId?: string;
};

export type ExportDiagnosticsInput = {
  plan: EditPlan;
  hasAudio: boolean;
  environment: ExportEnvironment;
  check?: CanRenderCheck;
  bitrate: ExportBitrate;
  error?: unknown;
  now?: string;
  assets?: AssetCheck[];
  stage?: string;
  remotionVersion?: string;
};

const videoAudioTemplates = new Set<string>([editorialTemplate, interiorTemplate]);

/**
 * Only Material Editorial V1 and Interior Showcase render video sound. All
 * other templates mount their <Video> elements with `muted`. A scene volume
 * left over in a saved project must not turn a silent export into an AAC
 * requirement.
 */
export function planVideoAudioCount(plan: EditPlan) {
  if (!videoAudioTemplates.has(plan.template.id)) return 0;
  return plan.scenes.filter((scene) =>
    (scene.kind === "video" && (scene.volume ?? 0) > 0)
    || (scene.secondary?.kind === "video" && (scene.secondary.volume ?? 0) > 0)).length;
}

export function planHasAudio(plan: EditPlan) {
  const audioTracks = plan.audio.filter((track) => track.duration > 0).length;
  return audioTracks > 0 || planVideoAudioCount(plan) > 0;
}

export function planAudioSummary(plan: EditPlan) {
  const audioTracks = plan.audio.filter((track) => track.duration > 0).length;
  const videoAudioTracks = planVideoAudioCount(plan);
  return { audioTracks, videoAudioTracks, hasAudio: audioTracks > 0 || videoAudioTracks > 0 };
}

function issuesOf(check: CanRenderCheck | undefined, type: CanRenderIssue["type"]) {
  return check?.issues.filter((issue) => issue.type === type) ?? [];
}

function firstIssue(check: CanRenderCheck | undefined, type: CanRenderIssue["type"]) {
  return issuesOf(check, type)[0];
}

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "неизвестная ошибка";
  return message.replace(/(?:blob:|data:|file:|https?:\/\/|[a-z]:\\)\S+/gi, "[скрыто]").slice(0, 600);
}

function errorCheck(check: ExportDiagnosticCheck) {
  return check.status === "error";
}

function push(checks: ExportDiagnosticCheck[], check: ExportDiagnosticCheck) {
  checks.push(check);
}

export function diagnoseExport({
  plan, hasAudio, environment, check, bitrate, error, now, assets = [], stage, remotionVersion,
}: ExportDiagnosticsInput): ExportDiagnostics {
  const checks: ExportDiagnosticCheck[] = [];
  const audio = planAudioSummary(plan);
  const webCodecsIssue = firstIssue(check, "webcodecs-unavailable");
  const videoIssue = firstIssue(check, "video-codec-unsupported");
  const containerIssue = firstIssue(check, "container-codec-mismatch");
  const dimensionIssue = firstIssue(check, "invalid-dimensions");
  const audioIssue = firstIssue(check, "audio-codec-unsupported");
  const webglIssue = firstIssue(check, "webgl-unsupported");
  const outputIssue = firstIssue(check, "output-target-unsupported");
  const transparentIssue = firstIssue(check, "transparent-video-unsupported");

  push(checks, {
    id: "secure-context",
    label: "Защищённый контекст",
    status: environment.secureContext ? "ok" : "warning",
    detail: environment.secureContext
      ? "Страница открыта по HTTPS или на localhost."
      : "Страница открыта вне HTTPS/localhost. WebCodecs и буфер обмена могут быть недоступны.",
  });

  const webCodecsOk = environment.videoEncoder && !webCodecsIssue;
  push(checks, {
    id: "webcodecs",
    label: "WebCodecs",
    status: webCodecsOk ? "ok" : "error",
    detail: webCodecsOk
      ? "VideoEncoder доступен."
      : "WebCodecs VideoEncoder недоступен в этом браузере. Нужен Chrome или Edge с поддержкой WebCodecs.",
  });

  const h264Status: ExportDiagnosticStatus = !environment.videoEncoder || webCodecsIssue
    ? "skipped"
    : videoIssue || containerIssue ? "error" : "ok";
  push(checks, {
    id: "h264",
    label: "H.264",
    status: h264Status,
    detail: h264Status === "skipped"
      ? "Не проверено: WebCodecs недоступен."
      : h264Status === "error"
        ? "Браузер не может кодировать H.264 в MP4."
        : "Браузер может кодировать H.264 в MP4.",
  });

  const aacStatus: ExportDiagnosticStatus = !hasAudio
    ? "skipped"
    : audioIssue ? "error" : "ok";
  push(checks, {
    id: "aac",
    label: "AAC",
    status: aacStatus,
    detail: !hasAudio
      ? "Аудиодорожек нет — AAC не требуется, экспорт пойдёт без звука."
      : audioIssue ? "Браузер не может кодировать AAC. Звук не будет отключён автоматически." : "Браузер может кодировать AAC.",
  });

  const evenDimensions = plan.width > 0 && plan.height > 0 && plan.width % 2 === 0 && plan.height % 2 === 0;
  push(checks, {
    id: "dimensions",
    label: "Разрешение",
    status: evenDimensions && !dimensionIssue ? "ok" : "error",
    detail: evenDimensions && !dimensionIssue
      ? `${plan.width} × ${plan.height}, чётные стороны.`
      : `H.264 требует положительные чётные стороны; сейчас ${plan.width} × ${plan.height}.`,
  });

  const validFps = Number.isFinite(plan.fps) && plan.fps > 0;
  push(checks, {
    id: "fps",
    label: "FPS",
    status: validFps ? "ok" : "error",
    detail: validFps ? `${plan.fps} кадров/с.` : `Некорректный FPS: ${plan.fps}.`,
  });

  const validVideoBitrate = bitrate.videoBitrate === undefined || (Number.isFinite(bitrate.videoBitrate) && bitrate.videoBitrate > 0);
  const validAudioBitrate = bitrate.audioBitrate === undefined || (Number.isFinite(bitrate.audioBitrate) && bitrate.audioBitrate > 0);
  push(checks, {
    id: "bitrate",
    label: "Bitrate",
    status: validVideoBitrate && validAudioBitrate ? "ok" : "error",
    detail: `Видео: ${bitrate.videoBitrate ?? "по умолчанию"}; звук: ${hasAudio ? bitrate.audioBitrate ?? "по умолчанию" : "не используется"}.`,
  });

  const validSampleRate = Number.isFinite(bitrate.sampleRate) && bitrate.sampleRate > 0;
  push(checks, {
    id: "sample-rate",
    label: "Sample rate",
    status: validSampleRate ? "ok" : "error",
    detail: validSampleRate ? `${bitrate.sampleRate} Гц.` : `Некорректный sample rate: ${bitrate.sampleRate}.`,
  });

  push(checks, {
    id: "audio-tracks",
    label: "Аудиодорожки",
    status: audio.hasAudio ? "ok" : "skipped",
    detail: audio.hasAudio
      ? `Дорожек плана: ${audio.audioTracks}; видео со звуком: ${audio.videoAudioTracks}. Звук включён.`
      : "Дорожек плана нет, видео во всех шаблонах без звука. Muted: да.",
  });

  push(checks, {
    id: "webgl",
    label: "WebGL",
    status: webglIssue ? "error" : "ok",
    detail: webglIssue ? "WebGL недоступен; кадры нельзя отрисовать." : "WebGL доступен для отрисовки кадров.",
  });

  push(checks, {
    id: "container",
    label: "Контейнер",
    status: containerIssue ? "error" : "ok",
    detail: containerIssue ? "MP4 несовместим с выбранным кодеком." : "MP4 + H.264.",
  });

  push(checks, {
    id: "output-target",
    label: "Способ сохранения",
    status: outputIssue ? "error" : "ok",
    detail: outputIssue ? "Браузер не поддерживает выбранный способ сохранения файла." : `Браузерный target: ${check?.resolvedOutputTarget ?? "не проверен"}.`,
  });

  if (transparentIssue) {
    push(checks, {
      id: "transparent",
      label: "Прозрачность",
      status: "error",
      detail: "H.264 в MP4 не поддерживает прозрачность.",
    });
  }

  push(checks, {
    id: "render",
    label: "Рендер",
    status: error ? "error" : check && !check.canRender ? "error" : "ok",
    detail: error
      ? `${stage ?? "Рендер"}: ${errorMessage(error)}.`
      : check && !check.canRender
        ? "Предварительная проверка MP4 не пройдена."
        : "Предварительная проверка не нашла блокирующих ошибок.",
  });

  const mappedTypes = new Set<CanRenderIssue["type"]>([
    "webcodecs-unavailable", "video-codec-unsupported", "audio-codec-unsupported",
    "webgl-unsupported", "container-codec-mismatch", "invalid-dimensions",
    "output-target-unsupported", "transparent-video-unsupported",
  ]);
  const unhandled = (check?.issues ?? []).filter((issue) => issue.severity === "error" && !mappedTypes.has(issue.type));
  if (unhandled.length) {
    push(checks, {
      id: "remotion-issues",
      label: "Дополнительные ограничения",
      status: "error",
      detail: unhandled.map((issue) => errorMessage(issue.message)).join(" "),
    });
  }

  const errors = checks.filter(errorCheck);
  const summaryErrors = error || errors.length > 1 ? errors.filter((entry) => entry.id !== "render") : errors;
  const ok = errors.length === 0 && (!check || check.canRender) && !error;
  const summary = error
    ? `MP4 не создан: ${errorMessage(error)}. ${summaryErrors.map((entry) => entry.detail).join(" ")}`.trim()
    : !check
      ? "Проверка совместимости не выполнялась."
      : ok
        ? "Проверка совместимости пройдена."
        : `MP4 не создан. ${summaryErrors.map((entry) => entry.detail).join(" ")}`.trim();

  const failed = assets.find((asset) => asset.failed);
  const technical = [
    "Balans Media · MP4 export diagnostics",
    `Remotion: ${remotionVersion ?? "unknown"}`,
    `Stage: ${stage ?? "compatibility"}`,
    ...assets.map((asset) => "Asset: " + JSON.stringify({
      assetId: asset.assetId, name: errorMessage(asset.name), kind: asset.kind,
      mime: asset.mime, source: asset.source, availability: asset.availability, decode: asset.decode,
      scenes: asset.scenes.map(({ id, name }) => ({ id, name: errorMessage(name) })),
      failed: !!asset.failed,
    })),
    `Time: ${now ?? new Date().toISOString()}`,
    `User agent: ${environment.userAgent ?? "unknown"}`,
    `Secure context: ${environment.secureContext}`,
    `WebCodecs VideoEncoder: ${environment.videoEncoder}`,
    `WebCodecs AudioEncoder: ${environment.audioEncoder}`,
    "Container: mp4",
    `Video codec: h264 (resolved: ${check?.resolvedVideoCodec ?? "not checked"})`,
    `Audio codec: aac (resolved: ${check?.resolvedAudioCodec ?? "not checked"})`,
    `Muted: ${!hasAudio}`,
    `Audio tracks: ${audio.audioTracks}`,
    `Video audio tracks: ${audio.videoAudioTracks}`,
    `Has audio: ${hasAudio}`,
    `Dimensions: ${plan.width}x${plan.height}`,
    `FPS: ${plan.fps}`,
    `Video bitrate: ${bitrate.videoBitrate ?? "default"}`,
    `Audio bitrate: ${hasAudio ? bitrate.audioBitrate ?? "default" : "not used"}`,
    `Sample rate: ${bitrate.sampleRate}`,
    `canRenderMediaOnWeb: ${check ? check.canRender : "not run"}`,
    `Resolved output target: ${check?.resolvedOutputTarget ?? "not checked"}`,
    "Remotion issues:",
    ...(check?.issues.length ? check.issues.map((issue) => `- [${issue.severity}] ${issue.type}: ${errorMessage(issue.message)}`) : ["- none"]),
    ...(error ? [`Render error: ${errorMessage(error)}`] : []),
    "Checks:",
    ...checks.map((entry) => `- [${entry.status}] ${entry.id}: ${entry.detail}`),
  ].join("\n");

  return { ok, summary, checks, technical, failedAssetId: failed?.assetId };
}

export class ExportDiagnosticError extends Error {
  readonly diagnostics: ExportDiagnostics;

  constructor(diagnostics: ExportDiagnostics) {
    super(diagnostics.summary);
    this.name = "ExportDiagnosticError";
    this.diagnostics = diagnostics;
  }
}
