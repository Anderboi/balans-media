import type { VideoAsset } from "./model.ts";
import { layouts, mediaDefinitions, type LayoutId, type SceneSpec } from "./scene-registry.ts";

export const demoAssets: VideoAsset[] = [
  { id: "palette", name: "Палитра", kind: "image", durationMs: null, dimensions: { width: 420, height: 280 } },
  { id: "test-frame", name: "Тестовый кадр", kind: "image", durationMs: null, dimensions: { width: 320, height: 180 } },
];
export const demoUrls = { palette: "/motion-materials-composition.png", "test-frame": "/motion-clay-story.png" };

export function demoScene(layoutId: LayoutId, id: string = layoutId): SceneSpec {
  return {
    id, schemaVersion: 1, layoutId, themeId: "editorial", durationInFrames: 66,
    mediaSlots: Object.fromEntries(Object.entries(mediaDefinitions(layoutId)).map(([slot, definition]) => [
      slot, { assetId: "palette", fit: definition.fits[0], focusX: slot === "detail" ? 83 : 32, focusY: slot === "detail" ? 88 : 45, scale: 1, trimInFrames: 0 },
    ])),
    textSlots: layoutId === "E02" ? { title: "Тёплые оттенки", description: "Палитра светлого интерьера" }
      : layoutId === "M01" ? { title: "Светлый дуб", description: "Натуральная фактура для фасадов" }
      : layoutId === "F02" ? { title: "Красота в простоте.", description: "BALANS / INTERIOR STUDIES" } : {},
    motion: layoutId === "S01" ? { main: "pan-x", detail: "zoom-out" }
      : { main: layoutId === "E02" ? "reveal" : "zoom-in" },
    transition: layoutId === "E02" ? { id: "crossfade", durationInFrames: 12 }
      : layoutId === "M01" ? { id: "reveal", durationInFrames: 12 } : { id: "cut" },
    layoutParams: layoutId === "M01" ? { index: 1, count: 3 }
      : layoutId === "F02" ? { appearance: "gradient", alignment: "left", textColor: "light" } : {},
  };
}
export const demoScenes = (Object.keys(layouts) as LayoutId[]).map((id) => demoScene(id));
