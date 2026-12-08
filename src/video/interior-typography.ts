import type { EditPlan } from "../lib/video/edit-plan";
import type { FittedText } from "../lib/video/editorial-plan";
import { motionDesign as design } from "@/lib/video/motion-design";
import { minimalCoverTextPositions } from "@/lib/video/interior-cover";
import { editorialTextFitter } from "./editorial-typography";

const mono = { lineHeightRatio: 30 / 22, letterSpacing: 22 * 0.12 };

export async function prepareInteriorTypography(plan: EditPlan): Promise<EditPlan> {
  if (!plan.interior || plan.issues.some(({ level }) => level === "error")) return plan;
  const data = plan.interior;
  const allText = [...(data.cover?.metaLines ?? []), data.cover?.title,
    data.outro?.phrase, data.outro?.brand].filter(Boolean).join(" ");
  const measure = await editorialTextFitter(allText);
  const issues = [...plan.issues];
  const layout: Record<string, FittedText> = {};
  function fit(key: string, text: string | undefined, field: string,
    ...args: Parameters<typeof measure> extends [string, ...infer Rest] ? Rest : never) {
    if (!text?.trim()) return undefined;
    const fitted = measure(text, ...args);
    if (fitted) layout[key] = fitted;
    else issues.push({ level: "error", message: `${field} — сократите текст, он выходит за пределы кадра.` });
    return fitted;
  }

  if (data.cover?.style === "minimal") {
    const minimal = design.interiorCover.minimal;
    const meta = fit("cover-meta-minimal", data.cover.metaLines.join("\n"), "Обложка · метаданные",
      "IBM Plex Mono", minimal.meta.size, minimal.meta.min, minimal.meta.lines, minimal.meta.height,
      minimal.width, { lineHeightRatio: minimal.meta.lineRatio, letterSpacing: minimal.meta.letterSpacing });
    const metaHeight = meta ? meta.lines.length * meta.lineHeight : 0;
    const hasMeta = Boolean(meta);
    const hasTitle = Boolean(data.cover.title.trim());
    const divider = data.cover.divider && hasMeta && hasTitle;
    const verticalGap = hasMeta && hasTitle ? (divider ? minimal.dividerGap + minimal.titleGap : minimal.gap) : 0;
    const titleBudget = Math.max(120, minimal.bottom - minimal.top - metaHeight - verticalGap);
    const title = fit("cover-title", data.cover.title, "Обложка · заголовок", "Lora",
      minimal.title.size, minimal.title.min, minimal.title.lines, Math.min(minimal.title.height, titleBudget), minimal.width);
    if (title && !minimalCoverTextPositions(metaHeight, title.lines.length * title.lineHeight, hasMeta, true, divider).fits) {
      issues.push({ level: "warning", message: "Обложка — текст не помещается в безопасную область Y 300–800. Сократите текст или уменьшите заголовок." });
    }
  } else if (data.cover?.style !== "pure") {
    (data.cover?.metaLines ?? []).forEach((line, index) => {
      fit(`cover-meta-${index}`, line, `Обложка · метаданные ${index + 1}`,
        "IBM Plex Mono", 22, 16, 1, 30, 864, mono);
    });
    fit("cover-title", data.cover?.title, "Обложка · заголовок", "Lora", 104, 64, 3, 340, 780);
  }
  fit("outro-phrase", data.outro?.phrase, "Финал · фраза", "Lora", 96, 56, 2, 220, 800);
  if (data.outro?.brand) {
    fit("outro-brand", data.outro.brand, "Финал · брендинг", "IBM Plex Mono",
      26, 18, 1, 34, 500, { lineHeightRatio: 34 / 26, letterSpacing: 26 * 0.14 });
  }
  return { ...plan, issues, interior: { ...data, layout } };
}
