import type { CalculateMetadataFunction } from "remotion";
import { buildEditPlan, type EditPlan } from "../lib/video/edit-plan";
import { newProject, videoProjectSchema } from "../lib/video/model";
import { ClayStory, type VideoProps } from "./clay-story";

export const motionTemplates = {
  "clay-story": {
    id: "ClayStoryV1", version: 1, title: "Clay Story", description: "Короткая история из клипов или фотографий с титрами.",
    cover: "/motion-clay-story.png", schema: videoProjectSchema, defaults: newProject(),
    formats: ["vertical", "portrait", "square", "landscape"], requirements: ["Изображение или клип в каждой сцене"],
    build: buildEditPlan, component: ClayStory,
  },
} as const;

export function videoDimensions(plan: EditPlan) {
  return { width: plan.width, height: plan.height, fps: plan.fps, durationInFrames: plan.duration };
}

export const calculateVideoMetadata: CalculateMetadataFunction<VideoProps> = ({ props }) => videoDimensions(props.plan);
