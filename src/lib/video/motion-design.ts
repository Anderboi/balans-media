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
  outro: { ctaY: 478, progressY: 576, indexY: 600, indexWidth: 490, row: 44, number: 22,
    rowGap: 12, thumbnailX: 642, thumbnailWidth: 330, thumbnailHeight: 550, markY: 1512 },
} as const;

export const sceneThemes = { editorial: { title: "Тёплая бумага", ...editorialTheme } } as const;
