import "@fontsource/lora/400.css";
import "@fontsource/lora/400-italic.css";
import "@fontsource/inter/400.css";
import "@fontsource/ibm-plex-mono/400.css";
import type { EditPlan } from "../lib/video/edit-plan";
import { editorialBrandName, editorialV2Template } from "../lib/video/model";
import { editorialTheme as theme, type FittedText } from "../lib/video/editorial-plan";
import { motionDesign as design } from "../lib/video/motion-design";

type FitOptions = { lineHeightRatio?: number; letterSpacing?: number };

export async function editorialTextFitter(allText: string) {
  await Promise.all([
    document.fonts.load('400 120px Lora', allText),
    document.fonts.load('italic 400 120px Lora', "подборку"),
    document.fonts.load('400 38px Inter', allText),
    document.fonts.load('400 28px "IBM Plex Mono"', `BALANS 01 / 20 ${allText}`),
  ]);
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw new Error("Браузер не смог проверить размеры текста.");
  return function fit(text: string, family: string, max: number, min: number, lines: number, height: number,
    width: number = theme.width, options: FitOptions = {}): FittedText | undefined {
    const paragraphs = text.trim().split(/\r?\n/).filter((line) => line.trim());
    const lineWidth = (line: string) => context!.measureText(line).width + (options.letterSpacing ?? 0) * Math.max(0, line.length - 1);
    for (let size = max; size >= min; size -= 2) {
      context!.font = `400 ${size}px ${family}`;
      const wrapped: string[] = [];
      for (const paragraph of paragraphs) {
        let line = "";
        for (const word of paragraph.trim().split(/\s+/)) {
          const joined = line ? `${line} ${word}` : word;
          if (line && lineWidth(joined) > width - 8) {
            wrapped.push(line);
            line = word;
          } else line = joined;
        }
        wrapped.push(line);
      }
      const lineHeight = options.lineHeightRatio
        ? Math.ceil(size * options.lineHeightRatio)
        : family === design.fonts.body && size === theme.body ? design.text.bodyLine : Math.ceil(size * 1.1);
      if (wrapped.length <= lines && wrapped.length * lineHeight <= height && wrapped.every((line) => lineWidth(line) <= width - 8)) {
        return { lines: wrapped, size, lineHeight };
      }
    }
  };
}

export async function prepareEditorialTypography(plan: EditPlan): Promise<EditPlan> {
  if (plan.template.id === editorialV2Template) return prepareEditorialTypographyV2(plan);
  if (!plan.editorial || plan.issues.some(({ level }) => level === "error")) return plan;
  const data = plan.editorial;
  const allText = [plan.title, data.subtitle, data.boardCaption, data.cta, ...plan.scenes.map(({ title }) => title),
    ...Object.values(data.descriptions)].join(" ");
  const measure = await editorialTextFitter(allText);
  const issues = [...plan.issues];
  const layout: Record<string, FittedText> = {};
  function fit(key: string, text: string, field: string, ...args: Parameters<typeof measure> extends [string, ...infer Rest] ? Rest : never) {
    const fitted = measure(text, ...args);
    if (fitted) layout[key] = fitted;
    else issues.push({ level: "error", message: `${field} — сократите текст, он выходит за пределы кадра.` });
  }

  fit("intro-title", plan.title, "Обложка · заголовок", "Lora", theme.heading, 60, 2, 225);
  fit("intro-subtitle", data.subtitle, "Обложка · подзаголовок", "Inter", 38, 32, 2, 104);
  fit("board-title", data.boardTitle, "Общая композиция · заголовок", "Lora", 112, 60, 2, 200);
  fit("board-caption", data.boardCaption, "Общая композиция · подпись", "Inter", 38, 32, 2, 104);
  for (const scene of plan.scenes.slice(2, -1)) {
    fit(scene.id, scene.title, `${scene.label} · название`, "Lora", 120, 56, 2, 132);
    fit(`description-${scene.id}`, data.descriptions[scene.id], `${scene.label} · описание`, "Inter", 38, 32, 2, 104);
    fit(`index-${scene.id}`, scene.title, `${scene.label} · название в финале`, "Inter", 34, 20, 2, 44, 420);
  }
  fit("outro-title", plan.scenes.at(-1)?.title ?? "", "Финал · заголовок", "Lora", 112, 56, 2, 204);
  fit("outro-cta", data.cta, "Финал · призыв", "Inter", 38, 32, 2, 84);
  return { ...plan, issues, editorial: { ...data, layout } };
}

async function prepareEditorialTypographyV2(plan: EditPlan): Promise<EditPlan> {
  if (!plan.editorial || plan.issues.some(({ level }) => level === "error")) return plan;
  const data = plan.editorial;
  const cards = data.outroCards ?? [];
  const itemScenes = cards.length
    ? cards.flatMap(({ itemIds }) => itemIds.flatMap((id) => plan.scenes.find((scene) => scene.id === id) ?? []))
    : plan.scenes.slice(2, -1);
  const brandName = editorialBrandName(data.branding);
  const allText = [plan.title, data.subtitle, ...itemScenes.map(({ title }) => title), data.cta,
    ...Object.values(data.descriptions), brandName].join(" ");
  const measure = await editorialTextFitter(allText);
  const issues = [...plan.issues];
  const layout: Record<string, FittedText> = {};
  function fit(key: string, text: string, field: string, ...args: Parameters<typeof measure> extends [string, ...infer Rest] ? Rest : never) {
    const fitted = measure(text, ...args);
    if (fitted) layout[key] = fitted;
    else issues.push({ level: "error", message: `${field} — сократите текст, он выходит за пределы кадра.` });
  }

  fit("intro-title", plan.title, "Обложка · заголовок", "Lora", theme.heading, 60, 2, 225);
  fit("intro-subtitle", data.subtitle, "Обложка · подзаголовок", "Inter", 38, 32, 2, 104);
  for (const scene of itemScenes) {
    fit(scene.id, scene.title, `${scene.label} · название`, "Lora", 120, 56, 2, 132);
    fit(`description-${scene.id}`, data.descriptions[scene.id], `${scene.label} · описание`, "Inter", 38, 32, 2, 104);
  }
  fit("outro-v2-title", plan.scenes.find(({ id }) => id.startsWith("editorial-outro"))?.title ?? "",
    "Финал · заголовок", "Lora", 104, 80, 2, 220, 864);
  if (brandName) {
    const brandWidth = (data.outroCards?.length ?? 1) > 1
      ? theme.width - design.outroV2.indicatorReserve
      : theme.width;
    fit("outro-v2-brand", brandName, "Финал · название компании", "IBM Plex Mono",
      design.outroV2.footerSize, 20, 1, design.outroV2.footerLine, brandWidth,
      { lineHeightRatio: design.outroV2.footerLine / design.outroV2.footerSize,
        letterSpacing: Number.parseFloat(design.text.monoSpacing) * design.outroV2.footerSize });
  }

  for (const card of cards.length ? cards : [{ itemIds: itemScenes.map(({ id }) => id), startIndex: 0, index: 0, total: 1, id: "" }]) {
    const cardItems = card.itemIds.flatMap((id) => itemScenes.find((scene) => scene.id === id) ?? []);
    const twoColumns = card.total === 1 && (cardItems.length >= 7 || (cardItems.length >= 4 && cardItems.length <= 6
      && cardItems.some(({ title }) => title.length > 32)));
    const max = twoColumns ? 40 : cardItems.length <= 3 ? 46 : 44;
    const height = twoColumns ? 132 : cardItems.length <= 3 ? 112 : 96;
    for (const scene of cardItems) {
      fit(`outro-v2-index-${scene.id}`, scene.title, `${scene.label} · название в финале`, "Inter", max, 40, 3,
        height, twoColumns ? 412 : 864);
    }
  }
  return { ...plan, issues, editorial: { ...data, layout } };
}
