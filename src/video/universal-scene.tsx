import { Video } from "@remotion/media";
import type { ReactNode } from "react";
import { AbsoluteFill, Img, Sequence, useCurrentFrame } from "remotion";
import { motionDesign as design } from "../lib/video/motion-design";
import { type CompiledScene, type ResolvedSlot } from "../lib/video/scene-plan";
import { layouts, mediaDefinitions, themes, type LayoutId } from "../lib/video/scene-registry";
import { motionAt, transitionAt } from "../lib/video/scene-motion";
import type { VideoProps } from "./clay-story";
import { MaterialEditorialLayout } from "./material-editorial";
import { VideoAudio } from "./video-audio";

type LayoutProps = { scene: CompiledScene; slots: Record<string, ReactNode> };

function FullBleed({ slots }: LayoutProps) {
  return slots.main;
}

function Cinema({ scene, slots }: LayoutProps) {
  const theme = themes[scene.themeId];
  const title = scene.fitted?.title;
  const description = scene.fitted?.description;
  return <>
    {slots.main}
    {title && <div style={{ position: "absolute", bottom: design.cinema.textEdge, left: theme.margin, width: theme.width,
      whiteSpace: "pre-line", fontFamily: design.fonts.heading, fontSize: title.size, lineHeight: `${title.lineHeight}px` }}>
      {title.lines.join("\n")}
    </div>}
    {description && <div style={{ position: "absolute", top: design.cinema.textEdge, left: theme.margin, width: theme.width,
      whiteSpace: "pre-line", fontFamily: design.fonts.body, fontSize: description.size, lineHeight: `${description.lineHeight}px`, color: theme.muted }}>
      {description.lines.join("\n")}
    </div>}
  </>;
}

function Duo({ slots }: LayoutProps) {
  return <>{slots.main}{slots.detail}</>;
}

function MaterialEditorial({ scene, slots }: LayoutProps) {
  const { index, count } = layouts.M01.params.parse(scene.layoutParams);
  return <MaterialEditorialLayout title={scene.fitted?.title} description={scene.fitted?.description}
    count={count} index={index - 1} duration={scene.durationInFrames} media={slots.main} compressEntrance />;
}

const layoutComponents: Record<LayoutId, (props: LayoutProps) => ReactNode> = {
  F01: FullBleed, E02: Cinema, S01: Duo, M01: MaterialEditorial,
};

function videoBox(slot: ResolvedSlot, width: number, height: number) {
  const size = slot.dimensions;
  if (!size) return { width, height };
  const ratio = (slot.fit === "cover" ? Math.max : Math.min)(width / size.width, height / size.height);
  const scaledWidth = size.width * ratio;
  const scaledHeight = size.height * ratio;
  return {
    width: scaledWidth, height: scaledHeight,
    marginLeft: (width - scaledWidth) * slot.focusX / 100,
    marginTop: (height - scaledHeight) * slot.focusY / 100,
  };
}

function Scene({ scene, urls, guides }: {
  scene: CompiledScene; urls: VideoProps["urls"]; guides?: VideoProps["sceneGuides"];
}) {
  const frame = useCurrentFrame();
  const theme = themes[scene.themeId];
  const Layout = layoutComponents[scene.layoutId];
  const definitions = mediaDefinitions(scene.layoutId);
  const slots = Object.fromEntries(Object.entries(scene.mediaSlots).map(([id, slot]) => {
    const source = urls[slot.assetId];
    const [left, top, width, height] = definitions[id].box;
    const move = motionAt(scene.motion[id] ?? "static", frame, scene.durationInFrames);
    const transform = `translate(${move.x}%, ${move.y}%) scale(${slot.scale * move.scale})`;
    const style = { width: "100%", height: "100%", objectFit: slot.fit, objectPosition: `${slot.focusX}% ${slot.focusY}%` };
    return [id, <div key={id} style={{ position: "absolute", left, top, width, height, overflow: "hidden" }}>
      {source && <AbsoluteFill style={{ clipPath: move.hidden ? `inset(${move.hidden}% 0 0 0)` : undefined }}>
        <AbsoluteFill style={{ transform }}>
          {slot.kind === "video" ? <Video src={source} trimBefore={slot.trimInFrames}
            trimAfter={slot.trimInFrames + scene.durationInFrames} objectFit={slot.fit} muted style={videoBox(slot, width, height)} />
            : <Img src={source} style={style} />}
        </AbsoluteFill>
      </AbsoluteFill>}
    </div>];
  }));
  const guideBorder = "2px dashed #9B4D35";
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, color: theme.text, overflow: "hidden",
    ...transitionAt(scene.transition.id, frame, scene.overlap) }}>
    <Layout scene={scene} slots={slots} />
    {guides?.safe && <AbsoluteFill style={{ ...design.safe, width: "auto", height: "auto", border: guideBorder, pointerEvents: "none" }} />}
    {guides?.slots && Object.entries(definitions).map(([id, { box: [left, top, width, height] }]) =>
      <div key={id} style={{ position: "absolute", boxSizing: "border-box", left, top, width, height,
        border: "3px dashed #537566", pointerEvents: "none" }} />)}
  </AbsoluteFill>;
}

export function UniversalScene({ plan, urls, sceneGuides }: VideoProps) {
  return <AbsoluteFill style={{ backgroundColor: themes.editorial.canvas }}>
    {plan.universal?.map((scene) => <Sequence key={scene.id} name={layouts[scene.layoutId].title}
      from={scene.from} durationInFrames={scene.durationInFrames}>
      <Scene scene={scene} urls={urls} guides={sceneGuides} />
    </Sequence>)}
    <VideoAudio plan={plan} urls={urls} />
  </AbsoluteFill>;
}
