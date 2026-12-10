import { videoFonts } from "../lib/video/fonts";
import { prepareEditorialTypography } from "./editorial-typography";
import type { VideoProps } from "./clay-story";
import { calculateVideoMetadata, videoComposition, videoDimensions } from "./registry";
import { prepareSceneTypography } from "./scene-typography";
import { missingAssets } from "../lib/video/edit-plan";
import {
  diagnoseExport, ExportDiagnosticError, planHasAudio, type ExportBitrate, type ExportEnvironment,
} from "./export-diagnostics";

export type RenderProvider<Output> = {
  render: (input: VideoProps, signal: AbortSignal, onProgress: (ratio: number) => void) => Promise<Output>;
};

function browserEnvironment(): ExportEnvironment {
  return {
    secureContext: typeof window !== "undefined" ? window.isSecureContext : false,
    videoEncoder: typeof VideoEncoder !== "undefined",
    audioEncoder: typeof AudioEncoder !== "undefined",
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
  };
}

export const browserRenderProvider: RenderProvider<Blob> = {
  async render(input, signal, onProgress) {
    if (input.plan.editorial && !input.plan.editorial.layout) {
      input = { ...input, plan: await prepareEditorialTypography(input.plan) };
    }
    if (input.plan.universal) {
      input = { plan: input.plan.universal.some(({ fitted }) => !fitted) ? await prepareSceneTypography(input.plan) : input.plan, urls: input.urls };
      if (missingAssets(input.plan, input.urls).length) throw new Error("Не все исходники доступны для экспорта.");
    }
    const issue = input.plan.issues.find(({ level }) => level === "error");
    if (issue) throw new Error(issue.message);
    signal.throwIfAborted();
    const { canRenderMediaOnWeb, renderMediaOnWeb } = await import("@remotion/web-renderer");
    const { width, height } = input.plan;
    const hasAudio = planHasAudio(input.plan);
    const encoding = { container: "mp4", videoCodec: "h264", audioCodec: "aac", muted: !hasAudio } as const;
    // Material V2 and Interior have always exported with these quality settings.
    // Other templates use Remotion defaults; sampleRate is 48 kHz in both cases.
    const quality: ExportBitrate = input.plan.materialsV2 || input.plan.interior
      ? { videoBitrate: 12_000_000, audioBitrate: 192_000, sampleRate: 48_000 }
      : { sampleRate: 48_000 };
    const bitrate = quality;
    const environment = browserEnvironment();
    let check: Awaited<ReturnType<typeof canRenderMediaOnWeb>>;
    try {
      // Keep the preview and the real render on the same container, codecs,
      // dimensions, mute flag and bitrates. canRenderMediaOnWeb does not accept
      // fps or sampleRate; diagnoseExport checks those separately.
      check = await canRenderMediaOnWeb({
        ...encoding, width, height,
        ...(quality.videoBitrate ? { videoBitrate: quality.videoBitrate } : {}),
        ...(quality.audioBitrate ? { audioBitrate: quality.audioBitrate } : {}),
      });
    } catch (error) {
      throw new ExportDiagnosticError(diagnoseExport({
        plan: input.plan, hasAudio, environment, bitrate, error,
      }));
    }
    const precheck = diagnoseExport({
      plan: input.plan, hasAudio, environment, check, bitrate,
    });
    if (!check.canRender || !precheck.ok) throw new ExportDiagnosticError(precheck);
    const fonts = input.plan.fonts;
    if (fonts) {
      const intro = videoFonts[fonts.intro];
      const labels = videoFonts[fonts.labels];
      await Promise.all([
        document.fonts.load(`400 96px "${intro.family}"`, input.plan.title),
        document.fonts.load(`${labels.captionWeight} 45px "${labels.family}"`, input.plan.scenes.map(({ title }) => title).join(" ")),
        ...(input.plan.materialsV2 ? [
          document.fonts.load(`400 40px "${labels.family}"`, input.plan.materialsV2.samples.map(({ use }) => use).join(" ")),
          document.fonts.load(`${labels.captionWeight} 36px "${labels.family}"`, input.plan.materialsV2.studio),
          document.fonts.load('400 30px "IBM Plex Mono"', "01/06"),
        ] : []),
      ]);
      signal.throwIfAborted();
    }
    const template = videoComposition(input.plan);
    try {
      const result = await renderMediaOnWeb({
        ...encoding, ...quality, signal, onProgress: ({ progress }) => onProgress(progress), inputProps: input,
        composition: {
          id: template.id, component: template.component, defaultProps: input,
          ...videoDimensions(input.plan), calculateMetadata: calculateVideoMetadata,
        },
      });
      return await result.getBlob();
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ExportDiagnosticError(diagnoseExport({
        plan: input.plan, hasAudio, environment, check, bitrate, error,
      }));
    }
  },
};
