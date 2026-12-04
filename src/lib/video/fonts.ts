export const videoFonts = {
  golos: { label: "Golos Text", family: "Golos Text Variable", captionWeight: 500 },
  "pt-sans": { label: "PT Sans", family: "PT Sans", captionWeight: 400 },
  "pt-serif": { label: "PT Serif", family: "PT Serif", captionWeight: 400 },
  rubik: { label: "Rubik", family: "Rubik Variable", captionWeight: 500 },
  montserrat: { label: "Montserrat", family: "Montserrat Variable", captionWeight: 500 },
  "open-sans": { label: "Open Sans", family: "Open Sans Variable", captionWeight: 500 },
  cormorant: { label: "Cormorant", family: "Cormorant Variable", captionWeight: 500 },
  "playfair-display": { label: "Playfair Display", family: "Playfair Display Variable", captionWeight: 500 },
} as const;

export type VideoFont = keyof typeof videoFonts;
export type MaterialsFonts = { intro: VideoFont; labels: VideoFont };
export const defaultMaterialsFonts: MaterialsFonts = { intro: "pt-serif", labels: "golos" };
