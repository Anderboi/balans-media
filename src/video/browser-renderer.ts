import { VERSION } from "remotion";
import { videoFonts } from "../lib/video/fonts";
import { prepareEditorialTypography } from "./editorial-typography";
import type { VideoProps } from "./clay-story";
import { calculateVideoMetadata, videoComposition, videoDimensions } from "./registry";
import { prepareSceneTypography } from "./scene-typography";
import { snapshotExport, withExportAssets, type ExportInput } from "./export-assets";
import {
  diagnoseExport, ExportDiagnosticError, planHasAudio, type ExportBitrate, type ExportEnvironment,
} from "./export-diagnostics";

export type RenderProvider<Output> = {
  render: (input: ExportInput, signal: AbortSignal, onProgress: (ratio: number) => void,
    onStage?: (stage: string, details?: string) => void) => Promise<Output>;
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
  async render(source, signal, onProgress, onStage) {
    signal.throwIfAborted();
    let stage = "Проверка материалов";
    const snapshot = snapshotExport(source);
    onStage?.(stage);
    let { plan } = snapshot;
    if (plan.editorial && !plan.editorial.layout) plan = await prepareEditorialTypography(plan);
    if (plan.universal?.some(({ fitted }) => !fitted)) plan = await prepareSceneTypography(plan);
    const issue = plan.issues.find(({ level }) => level === "error");
    if (issue) throw new Error(issue.message);
    signal.throwIfAborted();
    const { canRenderMediaOnWeb, renderMediaOnWeb } = await import("@remotion/web-renderer");
    const { width, height } = plan;
    const hasAudio = planHasAudio(plan);
    const encoding = { container: "mp4", videoCodec: "h264", audioCodec: "aac", muted: !hasAudio } as const;
    // Material V2 and Interior have always exported with these quality settings.
    // Other templates use Remotion defaults; sampleRate is 48 kHz in both cases.
    const quality: ExportBitrate = plan.materialsV2 || plan.interior
      ? { videoBitrate: 12_000_000, audioBitrate: 192_000, sampleRate: 48_000 }
      : { sampleRate: 48_000 };
    const bitrate = quality;
    const environment = browserEnvironment();
    let check: Awaited<ReturnType<typeof canRenderMediaOnWeb>>;
    function report(name: string) {
      stage = name;
      onStage?.(stage);
    }
    const diagnostic = (error?: unknown) => diagnoseExport({
      plan, hasAudio, environment, check, bitrate, error, stage, assets: snapshot.checks, remotionVersion: VERSION,
    });
    try {
      // Keep the preview and the real render on the same container, codecs,
      // dimensions, mute flag and bitrates. canRenderMediaOnWeb does not accept
      // fps or sampleRate; diagnoseExport checks those separately.
      check = await canRenderMediaOnWeb({
        ...encoding, width, height,
        ...(quality.videoBitrate ? { videoBitrate: quality.videoBitrate } : {}),
        ...(quality.audioBitrate ? { audioBitrate: quality.audioBitrate } : {}),
      });
      const precheck = diagnostic();
      if (!check.canRender || !precheck.ok) throw new ExportDiagnosticError(precheck);
      signal.throwIfAborted();
      report("Подготовка ресурсов");
      const fonts = plan.fonts;
      if (fonts) {
        const intro = videoFonts[fonts.intro];
        const labels = videoFonts[fonts.labels];
        await Promise.all([
          document.fonts.load(`400 96px "${intro.family}"`, plan.title),
          document.fonts.load(`${labels.captionWeight} 45px "${labels.family}"`, plan.scenes.map(({ title }) => title).join(" ")),
          ...(plan.materialsV2 ? [
            document.fonts.load(`400 40px "${labels.family}"`, plan.materialsV2.samples.map(({ use }) => use).join(" ")),
            document.fonts.load(`${labels.captionWeight} 36px "${labels.family}"`, plan.materialsV2.studio),
            document.fonts.load('400 30px "IBM Plex Mono"', "01/06"),
          ] : []),
        ]);
        signal.throwIfAborted();
      }
      const template = videoComposition(plan);
      const blob = await withExportAssets(snapshot, signal, async (urls) => {
        const input: VideoProps = { plan, urls };
        report("Рендеринг видео");
        const result = await renderMediaOnWeb({
          ...encoding, ...quality, signal, onProgress: ({ progress }) => onProgress(progress), inputProps: input,
          composition: {
            id: template.id, component: template.component, defaultProps: input,
            ...videoDimensions(plan), calculateMetadata: calculateVideoMetadata,
          },
        });
        signal.throwIfAborted();
        report("Сохранение файла");
        return result.getBlob();
      });
      signal.throwIfAborted();
      stage = "Экспорт завершён";
      onStage?.(stage, diagnostic().technical);
      return blob;
    } catch (error) {
      if (signal.aborted || error instanceof ExportDiagnosticError) throw error;
      throw new ExportDiagnosticError(diagnostic(error));
    }
  },
};
