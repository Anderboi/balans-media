import type { CalculateMetadataFunction } from "remotion";
import { buildEditPlan, type EditPlan } from "../lib/video/edit-plan";
import { newMaterialsSettings, newProject, videoProjectSchema } from "../lib/video/model";
import { ClayStory, type VideoProps } from "./clay-story";
import { MaterialsComposition } from "./materials-composition";

export const motionTemplates = {
  "clay-story": {
    id: "ClayStoryV1", version: 1, title: "Clay Story", description: "Короткая история из клипов или фотографий с титрами.",
    cover: "/motion-clay-story.png", schema: videoProjectSchema, defaults: newProject(),
    formats: ["vertical", "portrait", "square", "landscape"], requirements: ["Изображение или клип в каждой сцене"],
    build: buildEditPlan, component: ClayStory,
  },
  "materials-composition": {
    id: "MaterialsCompositionV1", version: 1, title: "Композиция материалов",
    description: "Интерьер, мудборд и образцы материалов в ритме музыки.", cover: "/motion-materials-composition.png",
    schema: videoProjectSchema,
    defaults: { ...newProject("Из чего собран этот интерьер"), motionTemplateId: "materials-composition",
      videoTemplateId: "materials-composition", materials: newMaterialsSettings() },
    formats: ["vertical", "vertical60"], requirements: ["Фото или видео интерьера", "Фото мудборда", "От 5 до 7 фотографий образцов"],
    build: buildEditPlan, component: MaterialsComposition,
  },
} as const;

export function videoDimensions(plan: EditPlan) {
  return { width: plan.width, height: plan.height, fps: plan.fps, durationInFrames: plan.duration };
}

export const calculateVideoMetadata: CalculateMetadataFunction<VideoProps> = ({ props }) => videoDimensions(props.plan);
