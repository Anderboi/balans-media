export const safeZoneModes = ["off", "balans", "instagram", "tiktok"] as const;
export type SafeZoneMode = (typeof safeZoneModes)[number];

export const safeZoneLabels: Record<SafeZoneMode, string> = {
  off: "Выключено",
  balans: "Balans Grid",
  instagram: "Instagram Reels",
  tiktok: "TikTok",
};

export const safeZoneHints: Record<SafeZoneMode, string> = {
  off: "Направляющие выключены.",
  balans: "Сетка Balans: поля 108 px, текст Y 250–1350, финал до Y 1560.",
  instagram: "Ориентировочно: 269 px сверху, 672 px снизу, 65 px по бокам; кнопки 227 × 768 справа.",
  tiktok: "Ориентировочно: 240 px сверху, 660 px снизу, 120 px по бокам; кнопки 300 px справа с Y 840.",
};

export const platformGuideDisclaimer =
  "Ориентировочные зоны: платформы публикуют точные значения для рекламных шаблонов; интерфейс органических постов может отличаться.";

export const balansSafeGrid = {
  width: 1080,
  height: 1920,
  margin: 108,
  textTop: 250,
  textBottom: 1350,
  finalBottom: 1560,
} as const;

export type SafeZoneBox = { left: number; top: number; width: number; height: number };
export type SafeZonePoint = { x: number; y: number };
export type SafeZonePlatform = {
  title: string;
  approximate: true;
  top: number;
  bottom: number;
  side: number;
  safe: readonly SafeZonePoint[];
  buttons: SafeZoneBox & { label: string };
  legend: string;
  note: string;
  sources: readonly string[];
};

/**
 * Approximate safe zones for platform overlays at 1080 × 1920.
 *
 * The platforms publish exact values for ad templates, not for organic posts.
 * The captured interface depends on device, caption length and app version, so
 * these rectangles are advisory. Sources are kept beside each platform.
 */
export const platformSafeZones = {
  instagram: {
    title: "Instagram Reels",
    approximate: true,
    top: 269,
    bottom: 672,
    side: 65,
    safe: [
      { x: 65, y: 269 }, { x: 1015, y: 269 }, { x: 1015, y: 1152 },
      { x: 853, y: 1152 }, { x: 853, y: 1248 }, { x: 65, y: 1248 },
    ],
    buttons: { left: 853, top: 1152, width: 227, height: 768, label: "кнопки" },
    legend: "верх 269 · низ 672 · бока 65",
    note: "Meta Ads Guide: 14% сверху, 35% снизу, 6% по бокам; кнопки 227 × 768.",
    sources: [
      "https://www.facebook.com/business/help/980593475366490",
      "https://shotstack.io/learn/vertical-video-safe-zones/",
      "https://seedance-2ai.org/tools/instagram-reels-safe-zone",
    ],
  },
  tiktok: {
    title: "TikTok",
    approximate: true,
    top: 240,
    bottom: 660,
    side: 120,
    safe: [
      { x: 120, y: 240 }, { x: 960, y: 240 }, { x: 960, y: 840 },
      { x: 780, y: 840 }, { x: 780, y: 1260 }, { x: 120, y: 1260 },
    ],
    buttons: { left: 780, top: 840, width: 300, height: 1080, label: "кнопки" },
    legend: "верх 240 · низ 660 · бока 120",
    note: "TikTok In-Feed safe zone 2025: 240 / 660 / 120; кнопки 300 px с Y 840.",
    sources: [
      "https://ads.tiktok.com/help/article/tiktok-auction-in-feed-ads",
      "https://shotstack.io/learn/vertical-video-safe-zones/",
      "https://seedance-2ai.org/tools/tiktok-safe-zone",
    ],
  },
} as const satisfies Record<"instagram" | "tiktok", SafeZonePlatform>;

export function isPlatformSafeZone(mode: SafeZoneMode): mode is "instagram" | "tiktok" {
  return mode === "instagram" || mode === "tiktok";
}

export function safeZonePoints(points: readonly SafeZonePoint[]) {
  return points.map(({ x, y }) => `${x},${y}`).join(" ");
}

export function boxesOverlap(a: SafeZoneBox, b: SafeZoneBox) {
  return a.left < b.left + b.width && a.left + a.width > b.left
    && a.top < b.top + b.height && a.top + a.height > b.top;
}

/** Rectangles covered by platform UI: top bar, bottom bar, side bands and the buttons corner. */
export function platformCoveredBoxes(mode: "instagram" | "tiktok"): SafeZoneBox[] {
  const platform = platformSafeZones[mode];
  const { width, height } = balansSafeGrid;
  return [
    { left: 0, top: 0, width, height: platform.top },
    { left: 0, top: height - platform.bottom, width, height: platform.bottom },
    { left: 0, top: 0, width: platform.side, height },
    { left: width - platform.side, top: 0, width: platform.side, height },
    { left: platform.buttons.left, top: platform.buttons.top, width: platform.buttons.width, height: platform.buttons.height },
  ];
}
