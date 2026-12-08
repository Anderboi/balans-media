import type { CalculateMetadataFunction } from "remotion";
import { buildEditPlan, type EditPlan } from "../lib/video/edit-plan";
import { defaultMaterialsV2, editorialTemplate, editorialV2Template, interiorTemplate, materialsV2Bpm, materialsV2Template, newEditorialSettings, newEditorialSettingsV2, newInteriorSettings, newMaterialsSettings, newProject, videoProjectSchema } from "../lib/video/model";
import { MaterialEditorial } from "./material-editorial";
import { MaterialEditorialV2 } from "./material-editorial-v2";
import { InteriorShowcase } from "./interior-showcase";
import { ClayStory, type VideoProps } from "./clay-story";
import { MaterialsComposition } from "./materials-composition";
import { MaterialsComposition2 } from "./materials-composition-2";
import { UniversalScene } from "./universal-scene";
import { universalTemplate } from "../lib/video/scene-plan";

export const motionTemplates = {
  [editorialTemplate]: {
    id: "MaterialCompositionEditorial", version: 1, title: "Material Composition",
    description: "Обложка, интерьер, материалы и финальный индекс.", cover: "/motion-materials-composition.png",
    schema: videoProjectSchema, defaults: { ...newProject(), motionTemplateId: editorialTemplate,
      videoTemplateId: editorialTemplate, editorial: newEditorialSettings() },
    formats: ["vertical"], requirements: ["Обложка", "Изображение общей композиции", "Хотя бы один материал"],
    build: buildEditPlan, component: MaterialEditorial,
  },
  [editorialV2Template]: {
    id: "MaterialCompositionEditorialV2", version: 1, title: "Material Composition Editorial V2",
    description: "Полноэкранная общая композиция и адаптивный финал с индексом материалов.",
    cover: "/motion-materials-composition.png", schema: videoProjectSchema,
    defaults: { ...newProject(), motionTemplateId: editorialV2Template, videoTemplateId: editorialV2Template,
      editorial: newEditorialSettingsV2() },
    formats: ["vertical"], requirements: ["Обложка", "Фото или видео общей композиции", "Хотя бы один материал"],
    build: buildEditPlan, component: MaterialEditorialV2,
  },
  [interiorTemplate]: {
    id: "InteriorShowcase", version: 1, title: "Interior Showcase",
    description: "Демонстрация интерьеров, архитектурных деталей и атмосферы пространства.",
    cover: "/motion-interior-showcase.png", schema: videoProjectSchema,
    defaults: { ...newProject("Interior Showcase"), motionTemplateId: interiorTemplate, videoTemplateId: interiorTemplate,
      interior: newInteriorSettings() },
    formats: ["vertical"], requirements: ["Обложка или хотя бы один кадр", "Для перспективы — два исходника"],
    build: buildEditPlan, component: InteriorShowcase,
  },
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
  [materialsV2Template]: {
    id: "MaterialsCompositionV2", version: 1, title: "Композиция материалов 2",
    description: "Интерьер, детали материалов, палитра и возврат к первому кадру.", cover: "/motion-materials-composition.png",
    schema: videoProjectSchema,
    defaults: { ...newProject("6 материалов\nмягкого\nминимализма"), motionTemplateId: materialsV2Template,
      videoTemplateId: materialsV2Template, materials: { ...newMaterialsSettings(), bpm: materialsV2Bpm, version2: defaultMaterialsV2 } },
    formats: ["vertical"], requirements: ["Фото или видео интерьера", "Фото мудборда", "От 5 до 7 фотографий образцов"],
    build: buildEditPlan, component: MaterialsComposition2,
  },
} as const;

export function videoDimensions(plan: EditPlan) {
  return { width: plan.width, height: plan.height, fps: plan.fps, durationInFrames: plan.duration };
}

export const calculateVideoMetadata: CalculateMetadataFunction<VideoProps> = ({ props }) => videoDimensions(props.plan);

export const universalComposition = { id: "UniversalSceneV1", component: UniversalScene } as const;
export function videoComposition(plan: EditPlan) {
  return plan.template.id === universalTemplate ? universalComposition : motionTemplates[plan.template.id];
}
