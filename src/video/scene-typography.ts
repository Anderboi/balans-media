import type { EditPlan } from "../lib/video/edit-plan";
import { editorialTheme, motionDesign } from "../lib/video/motion-design";
import { editorialTextFitter } from "./editorial-typography";

export async function prepareSceneTypography(plan: EditPlan): Promise<EditPlan> {
  if (!plan.universal || plan.issues.some(({ level }) => level === "error")) return plan;
  const measure = await editorialTextFitter(plan.universal.flatMap(({ textSlots }) => Object.values(textSlots)).join(" "));
  const issues = [...plan.issues];
  const universal = plan.universal.map((scene, index) => {
    const { heading, body } = motionDesign.fonts;
    const fitted: NonNullable<typeof scene.fitted> = {};
    if (scene.textSlots.title) {
      const title = measure(scene.textSlots.title, heading, editorialTheme.heading, 56, 2, 132);
      if (title) fitted.title = title;
      else issues.push({ level: "error", message: `Сцена ${index + 1} — сократите заголовок.` });
    }
    if (scene.textSlots.description) {
      const description = measure(scene.textSlots.description, body, editorialTheme.body, 32, 2, 104);
      if (description) fitted.description = description;
      else issues.push({ level: "error", message: `Сцена ${index + 1} — сократите описание.` });
    }
    return { ...scene, fitted };
  });
  return { ...plan, universal, issues };
}
