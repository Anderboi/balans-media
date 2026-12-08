import { videoFonts } from "../lib/video/fonts";
import { prepareEditorialTypography } from "./editorial-typography";
import type { VideoProps } from "./clay-story";
import { calculateVideoMetadata, videoComposition, videoDimensions } from "./registry";
import { prepareSceneTypography } from "./scene-typography";
import { missingAssets } from "../lib/video/edit-plan";

export type RenderProvider<Output> = {
  render: (input: VideoProps, signal: AbortSignal, onProgress: (ratio: number) => void) => Promise<Output>;
};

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
    const hasAudio = input.plan.audio.length > 0 || input.plan.scenes.some(({ kind, volume }) => kind === "video" && (volume ?? 0) > 0);
    const encoding = { container: "mp4", videoCodec: "h264", audioCodec: "aac", muted: !hasAudio } as const;
    const check = await canRenderMediaOnWeb({ ...encoding, width, height });
    if (!check.canRender) throw new Error("Браузер не поддерживает MP4 с этими параметрами. Нужна поддержка H.264 и AAC в WebCodecs.");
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
    const result = await renderMediaOnWeb({
      ...encoding, signal, onProgress: ({ progress }) => onProgress(progress), inputProps: input,
      ...(input.plan.materialsV2 || input.plan.interior ? { sampleRate: 48000, audioBitrate: 192_000, videoBitrate: 12_000_000 } : {}),
      composition: {
        id: template.id, component: template.component, defaultProps: input,
        ...videoDimensions(input.plan), calculateMetadata: calculateVideoMetadata,
      },
    });
    return result.getBlob();
  },
};
