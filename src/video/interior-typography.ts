import type { EditPlan } from "../lib/video/edit-plan";
import type { FittedText } from "../lib/video/editorial-plan";
import { editorialTextFitter } from "./editorial-typography";

const mono = { lineHeightRatio: 30 / 22, letterSpacing: 22 * 0.12 };

export async function prepareInteriorTypography(plan: EditPlan): Promise<EditPlan> {
  if (!plan.interior || plan.issues.some(({ level }) => level === "error")) return plan;
  const data = plan.interior;
  const allText = [data.cover?.eyebrow, data.cover?.title, data.cover?.area, data.cover?.location,
    data.cover?.project, data.outro?.phrase, data.outro?.brand].filter(Boolean).join(" ");
  const measure = await editorialTextFitter(allText);
  const issues = [...plan.issues];
  const layout: Record<string, FittedText> = {};
  function fit(key: string, text: string | undefined, field: string,
    ...args: Parameters<typeof measure> extends [string, ...infer Rest] ? Rest : never) {
    if (!text?.trim()) return;
    const fitted = measure(text, ...args);
    if (fitted) layout[key] = fitted;
    else issues.push({ level: "error", message: `${field} — сократите текст, он выходит за пределы кадра.` });
  }

  const meta = [data.cover?.eyebrow, data.cover?.area, data.cover?.location].filter(Boolean).join(" · ");
  fit("cover-meta", meta, "Обложка · надзаголовок, площадь и локация",
    "IBM Plex Mono", 22, 16, 1, 30, 864, mono);
  fit("cover-project", data.cover?.project, "Обложка · проект",
    "IBM Plex Mono", 22, 16, 1, 30, 864, mono);
  fit("cover-title", data.cover?.title, "Обложка · заголовок", "Lora", 104, 64, 3, 340, 780);
  fit("outro-phrase", data.outro?.phrase, "Финал · фраза", "Lora", 96, 56, 2, 220, 800);
  if (data.outro?.brand) {
    fit("outro-brand", data.outro.brand, "Финал · брендинг", "IBM Plex Mono",
      26, 18, 1, 34, 500, { lineHeightRatio: 34 / 26, letterSpacing: 26 * 0.14 });
  }
  return { ...plan, issues, interior: { ...data, layout } };
}
