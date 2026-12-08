import type { EditPlan } from "../lib/video/edit-plan";
import type { FittedText } from "../lib/video/editorial-plan";
import { coverTextLayout } from "@/lib/video/interior-cover";
import { motionDesign as design } from "@/lib/video/motion-design";
import { editorialTextFitter } from "./editorial-typography";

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

  const cover = data.cover;
  if (cover && cover.style !== "pure") {
    const minimalMode = cover.style === "minimal";
    const minimal = design.interiorCover.minimal;
    const width = minimalMode ? minimal.width : design.interiorCover.layout.metaWidth;
    const metadata = design.interiorCover.metadata;
    const metaOptions = { lineHeightRatio: metadata.lineRatio, letterSpacing: metadata.size * metadata.letterSpacing };
    const withSpacing = (fitted: FittedText | undefined, em: number) => fitted
      ? { ...fitted, letterSpacing: fitted.size * em } : undefined;
    const objectType = cover.meta.showObjectType
      ? withSpacing(fit("cover-object-type", cover.meta.objectType, "Обложка · тип объекта",
        "IBM Plex Mono", metadata.typeSize, metadata.typeMin, metadata.typeLines, metadata.typeHeight, width,
        { lineHeightRatio: metadata.lineRatio, letterSpacing: metadata.typeSize * metadata.typeLetterSpacing }),
      metadata.typeLetterSpacing)
      : undefined;
    const place = withSpacing(fit("cover-place", cover.meta.place, "Обложка · город и площадь",
      "IBM Plex Mono", metadata.size, metadata.min, metadata.lines, metadata.height, width, metaOptions),
    metadata.letterSpacing);
    const project = withSpacing(fit("cover-project", cover.meta.project, "Обложка · проект",
      "IBM Plex Mono", metadata.size, metadata.min, metadata.lines, metadata.height, width, metaOptions),
    metadata.letterSpacing);
    if (objectType) layout["cover-object-type"] = objectType;
    if (place) layout["cover-place"] = place;
    if (project) layout["cover-project"] = project;
    const heights = {
      objectType: objectType ? objectType.lines.length * objectType.lineHeight : 0,
      place: place ? place.lines.length * place.lineHeight : 0,
      project: project ? project.lines.length * project.lineHeight : 0,
      title: 0,
    };
    const titleText = cover.title;
    const hasTitle = Boolean(titleText.trim());
    const divider = cover.divider;
    const preliminary = coverTextLayout(cover.style, heights, hasTitle, divider);
    const titleMax = minimalMode ? minimal.title.size : design.interiorCover.layout.titleSize;
    const titleMin = minimalMode ? minimal.title.min : design.interiorCover.layout.titleMin;
    const titleWidth = minimalMode ? minimal.width : design.interiorCover.layout.titleWidth;
    const titleMaxHeight = minimalMode ? minimal.title.height : design.interiorCover.layout.titleHeight;
    const titleHeightBudget = Math.max(120, Math.min(titleMaxHeight,
      preliminary.maxBottom - (preliminary.titleTop ?? preliminary.metaBottom)));
    const title = fit("cover-title", titleText, "Обложка · заголовок", "Lora",
      titleMax, titleMin, 3, titleHeightBudget, titleWidth);
    const final = coverTextLayout(cover.style, {
      ...heights,
      title: title ? title.lines.length * title.lineHeight : 0,
    }, hasTitle, divider);
    if (!final.fits) {
      issues.push({ level: "warning", message: minimalMode
        ? "Обложка — текст не помещается в безопасную область Y 300–800. Сократите текст или уменьшите заголовок."
        : "Обложка — текст выходит за нижнюю границу кадра. Сократите метаданные или заголовок." });
    }
  }

  fit("outro-phrase", data.outro?.phrase, "Финал · фраза", "Lora", 96, 56, 2, 220, 800);
  if (data.outro?.brand) {
    fit("outro-brand", data.outro.brand, "Финал · брендинг", "IBM Plex Mono",
      26, 18, 1, 34, 500, { lineHeightRatio: 34 / 26, letterSpacing: 26 * 0.14 });
  }
  return { ...plan, issues, interior: { ...data, layout } };
}
