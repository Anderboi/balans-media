import { videoFonts } from "../lib/video/fonts";
import type { VideoProps } from "./clay-story";
import { calculateVideoMetadata, motionTemplates, videoDimensions } from "./registry";

export type RenderProvider<Output> = {
  render: (input: VideoProps, signal: AbortSignal, onProgress: (ratio: number) => void) => Promise<Output>;
};

export const browserRenderProvider: RenderProvider<Blob> = {
  async render(input, signal, onProgress) {
    const { canRenderMediaOnWeb, renderMediaOnWeb } = await import("@remotion/web-renderer");
    const { width, height } = input.plan;
    const encoding = { container: "mp4", videoCodec: "h264", audioCodec: "aac", muted: !input.plan.audio.length } as const;
    const check = await canRenderMediaOnWeb({ ...encoding, width, height });
    if (!check.canRender) throw new Error("Браузер не поддерживает MP4 с этими параметрами. Нужна поддержка H.264 и AAC в WebCodecs.");
    const fonts = input.plan.fonts;
    if (fonts) {
      const intro = videoFonts[fonts.intro];
      const labels = videoFonts[fonts.labels];
      await Promise.all([
        document.fonts.load(`400 96px "${intro.family}"`, input.plan.title),
        document.fonts.load(`${labels.captionWeight} 45px "${labels.family}"`, input.plan.scenes.map(({ title }) => title).join(" ")),
      ]);
      signal.throwIfAborted();
    }
    const template = motionTemplates[input.plan.template.id];
    const result = await renderMediaOnWeb({
      ...encoding, signal, onProgress: ({ progress }) => onProgress(progress), inputProps: input,
      composition: {
        id: template.id, component: template.component, defaultProps: input,
        ...videoDimensions(input.plan), calculateMetadata: calculateVideoMetadata,
      },
    });
    return result.getBlob();
  },
};
