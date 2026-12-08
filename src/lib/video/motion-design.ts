export const editorialTheme = {
  canvas: "#F3F0E8", text: "#201F1B", muted: "#706A60", lines: "#D6CFC2", accent: "#9B4D35",
  margin: 108, width: 864, top: 268, progressY: 662, mediaY: 720,
  heading: 120, body: 38, mono: 28,
} as const;

export const motionDesign = {
  fonts: { heading: "Lora", body: "Inter", metadata: "IBM Plex Mono" },
  safe: { top: 220, right: 108, bottom: 320, left: 108 },
  text: { bodyLine: 52, monoLine: 32, monoSpacing: "0.08em", subtitleY: 520, materialTitleY: 316, materialDescriptionY: 456 },
  progress: { gap: 12, height: 3 },
  cinema: { mediaY: 656, mediaHeight: 608, textEdge: 1320 },
  caption: {
    left: 108, right: 180, top: 250, bottom: 360, width: 792, textBottom: 1560,
    title: { size: 72, min: 48, lineHeight: 1.15, maxLines: 2 },
    description: { size: 24, lineHeight: 1.2, maxLines: 1, letterSpacing: 0.08 },
    gap: 24, panelPadding: 32,
    gradient: { from: 1000, to: 1920, start: "rgba(32, 31, 27, 0)", end: "rgba(32, 31, 27, 0.65)" },
    colors: { light: editorialTheme.canvas, dark: editorialTheme.text, panel: editorialTheme.canvas,
      panelText: editorialTheme.text, panelMuted: editorialTheme.muted },
  },
  outro: { ctaY: 478, progressY: 576, indexY: 600, indexWidth: 490, row: 44, number: 22,
    rowGap: 12, thumbnailX: 642, thumbnailWidth: 330, thumbnailHeight: 550, markY: 1512 },
  outroV2: { footerLineY: 1518, footerY: 1540, footerLine: 32, footerSize: 30, indicatorSize: 24, indicatorReserve: 140 },
  interiorCover: {
    metadata: { typeSize: 26, typeMin: 24, typeLines: 2, typeHeight: 68, typeLetterSpacing: 0.12,
      size: 36, min: 34, lines: 3, height: 140, letterSpacing: 0.04, lineRatio: 1.26 },
    layout: { left: 120, top: 276, metaStep: 34, metaWidth: 864, dividerWidth: 120, titleWidth: 780, titleSize: 140, titleMin: 64, titleHeight: 420, dividerGap: 14, titleGap: 26 },
    minimal: {
      left: 120, top: 300, bottom: 800, width: 840, gap: 24, dividerGap: 16, titleGap: 18,
      shadowPadX: 48, shadowPadY: 40,
      meta: { size: 40, min: 36, lines: 4, height: 220, lineRatio: 1.3, letterSpacing: 2.4 },
      title: { size: 140, min: 64, lines: 3, height: 420 },
      shadow: { alphas: [0.55, 0.4, 0] as const },
    },
    gradient: { middle: 380, soft: 690, end: 1080, alphas: [0.96, 0.90, 0.62, 0] as const },
    intensity: { min: 0, max: 100, step: 5, default: 100 },
    themes: {
      light: { veil: "#F3F0E8", title: "#201F1B", meta: "#706A60", minimalMeta: "#706A60", shadow: 0.32, line: "#706A60" },
      dark: { veil: "#201F1B", title: "#F3F0E8", meta: "#B9B3A7", minimalMeta: "#E3DCCD", shadow: 0.45, line: "#B9B3A7" },
    },
  },
} as const;

export const sceneThemes = { editorial: { title: "Тёплая бумага", ...editorialTheme } } as const;
