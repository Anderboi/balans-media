import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, Img, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { CSSProperties } from "react";
import type { EditScene } from "../lib/video/edit-plan";
import type { FittedText } from "../lib/video/editorial-plan";
import type { InteriorPlan } from "../lib/video/interior-plan";
import { editorialTheme as theme } from "../lib/video/motion-design";
import { motionDesign as design } from "../lib/video/motion-design";
import { coverTextLayout, coverVeilGradient, minimalCoverShadowGradient } from "../lib/video/interior-cover";
import { interiorMotionAt } from "../lib/video/interior-motion";
import type { InteriorMedia } from "../lib/video/model";
import type { VideoProps } from "./clay-story";
import { SafeZoneGuides } from "./safe-zone-guides";
import { VideoAudio } from "./video-audio";

const motion = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) } as const;
const titleX = 120;
const outroVeil = "linear-gradient(180deg, rgba(243,240,232,0.96) 0px, rgba(243,240,232,0.90) 380px, rgba(243,240,232,0.62) 690px, rgba(243,240,232,0) 1080px)";

function MediaLayer({ media, source, duration, video }: {
  media: InteriorMedia; source?: string; duration: number; video?: boolean;
}) {
  const frame = useCurrentFrame();
  const move = interiorMotionAt(media.motion, media.motionIntensity, frame / Math.max(1, duration - 1), media.fit);
  const position = `${media.focusX}% ${media.focusY}%`;
  const style: CSSProperties = { width: "100%", height: "100%", objectFit: media.fit, objectPosition: position };
  if (!source) return null;
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, overflow: "hidden" }}>
    <div style={{ position: "absolute", inset: 0, transform: `translate(${move.x}%, ${move.y}%) scale(${media.scale * move.scale})`,
      transformOrigin: move.origin ?? position }}>
      {video
        ? <Video src={source} trimBefore={Math.round(media.trimMs * 30 / 1000)}
          trimAfter={Math.round((media.endMs ?? media.trimMs + duration * 1000 / 30) * 30 / 1000)}
          objectFit={media.fit} muted={!media.volume} volume={media.volume} style={style} />
        : <Img src={source} style={style} />}
    </div>
  </AbsoluteFill>;
}

function Fitted({ text, top, left = titleX, width, family, color = theme.text, delay = 0, animate = true, fade = false }: {
  text?: FittedText; top: number; left?: number; width: number; family: string; color?: string; delay?: number;
  animate?: boolean; fade?: boolean;
}) {
  const frame = useCurrentFrame();
  if (!text?.lines.length) return null;
  const opacity = fade ? interpolate(frame, [0, 12], [0, 1], motion) : 1;
  return <div style={{ position: "absolute", left, top, width, fontFamily: family, fontWeight: 400,
    fontSize: text.size, lineHeight: `${text.lineHeight}px`, letterSpacing: text.letterSpacing ? `${text.letterSpacing}px` : undefined,
    color, opacity }}>
    {text.lines.map((line, index) => {
      const start = delay + index * 4;
      const shift = animate ? interpolate(frame, [start, start + 10], [100, 0], motion) : 0;
      return <div key={index} style={{ overflow: "hidden", height: text.lineHeight }}>
        <div style={{ transform: `translateY(${shift}%)`, whiteSpace: "pre" }}>{line}</div>
      </div>;
    })}
  </div>;
}

function CoverScene({ scene, plan, source }: { scene: EditScene; plan: InteriorPlan; source?: string }) {
  const frame = useCurrentFrame();
  const data = plan.cover;
  const layout = plan.layout ?? {};
  if (!data) return null;
  const colors = design.interiorCover.themes[data.theme];
  const type = layout["cover-object-type"];
  const place = layout["cover-place"];
  const project = layout["cover-project"];
  const title = layout["cover-title"];
  const hasText = Boolean(type || place || project || title);
  const heights = {
    objectType: type ? type.lines.length * type.lineHeight : 0,
    place: place ? place.lines.length * place.lineHeight : 0,
    project: project ? project.lines.length * project.lineHeight : 0,
    title: title ? title.lines.length * title.lineHeight : 0,
  };

  if (data.style === "pure") {
    return <AbsoluteFill style={{ backgroundColor: theme.canvas, overflow: "hidden" }}>
      <MediaLayer media={data.media} source={source} duration={scene.duration} video={scene.kind === "video"} />
    </AbsoluteFill>;
  }

  const positions = coverTextLayout(data.style, heights, Boolean(title), data.divider);
  if (data.style === "minimal") {
    const minimal = design.interiorCover.minimal;
    const shadow = hasText ? minimalCoverShadowGradient(colors.veil, data.veilIntensity, colors.shadow) : null;
    const fade = data.textAppearance === "fade";
    const appearanceOpacity = fade ? interpolate(frame, [0, 12], [0, 1], motion) : 1;
    return <AbsoluteFill style={{ backgroundColor: theme.canvas, overflow: "hidden" }}>
      <MediaLayer media={data.media} source={source} duration={scene.duration} video={scene.kind === "video"} />
      {shadow && <div style={{ position: "absolute", left: Math.max(0, minimal.left - minimal.shadowPadX),
        top: Math.max(0, minimal.top - minimal.shadowPadY),
        width: minimal.width + minimal.shadowPadX * 2,
        height: Math.max(0, positions.textBottom - minimal.top + minimal.shadowPadY * 2),
        background: shadow.background, maskImage: shadow.maskImage, WebkitMaskImage: shadow.maskImage,
        opacity: appearanceOpacity, pointerEvents: "none" }} />}
      {type && <Fitted text={type} top={positions.objectTypeTop!} left={minimal.left} width={minimal.width}
        family={design.fonts.metadata} color={colors.minimalMeta} animate={false} fade={fade} />}
      {place && <Fitted text={place} top={positions.placeTop!} left={minimal.left} width={minimal.width}
        family={design.fonts.metadata} color={colors.minimalMeta} animate={false} fade={fade} />}
      {project && <Fitted text={project} top={positions.projectTop!} left={minimal.left} width={minimal.width}
        family={design.fonts.metadata} color={colors.minimalMeta} animate={false} fade={fade} />}
      {positions.dividerY !== null && <div style={{ position: "absolute", left: minimal.left, top: positions.dividerY,
        width: design.interiorCover.layout.dividerWidth, height: 1, backgroundColor: colors.line, opacity: appearanceOpacity }} />}
      {positions.titleTop !== null && <Fitted text={title} top={positions.titleTop} left={minimal.left}
        width={minimal.width} family={design.fonts.heading} color={colors.title} animate={false} fade={fade} />}
    </AbsoluteFill>;
  }

  const veil = coverVeilGradient(colors.veil, data.veilIntensity);
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, overflow: "hidden" }}>
    <MediaLayer media={data.media} source={source} duration={scene.duration} video={scene.kind === "video"} />
    {hasText && veil && <AbsoluteFill style={{ background: veil }} />}
    {type && <Fitted text={type} top={positions.objectTypeTop!} width={design.interiorCover.layout.metaWidth}
      family={design.fonts.metadata} color={colors.meta} animate={false} />}
    {place && <Fitted text={place} top={positions.placeTop!} width={design.interiorCover.layout.metaWidth}
      family={design.fonts.metadata} color={colors.meta} animate={false} />}
    {project && <Fitted text={project} top={positions.projectTop!} width={design.interiorCover.layout.metaWidth}
      family={design.fonts.metadata} color={colors.meta} animate={false} />}
    {positions.dividerY !== null && <div style={{ position: "absolute", left: titleX, top: positions.dividerY,
      width: design.interiorCover.layout.dividerWidth, height: 1, backgroundColor: colors.line }} />}
    {positions.titleTop !== null && <Fitted text={title} top={positions.titleTop}
      width={design.interiorCover.layout.titleWidth} family={design.fonts.heading} color={colors.title}
      animate={data.textAppearance === "fade"} />}
  </AbsoluteFill>;
}

function SceneCaption({ text }: { text: string }) {
  if (!text.trim()) return null;
  return <div style={{ position: "absolute", left: 120, top: 1120, maxWidth: 840,
    backgroundColor: "rgba(243,240,232,0.88)", padding: "10px 14px", fontFamily: design.fonts.body,
    fontSize: 24, lineHeight: "32px", color: theme.muted }}>{text}</div>;
}

function BodyScene({ scene, data, source, secondSource }: { scene: EditScene; data: InteriorPlan["scenes"][number]; source?: string; secondSource?: string }) {
  if (data.kind !== "perspective") {
    return <AbsoluteFill style={{ backgroundColor: theme.canvas, overflow: "hidden" }}>
      <MediaLayer media={data.media} source={source} duration={scene.duration} video={scene.kind === "video"} />
      <SceneCaption text={scene.title} />
    </AbsoluteFill>;
  }
  const second = data.second;
  return <AbsoluteFill style={{ backgroundColor: theme.canvas }}>
    <SceneCaption text={scene.title} />
    <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 954, overflow: "hidden" }}>
      <MediaLayer media={data.media} source={source} duration={scene.duration} video={scene.kind === "video"} />
    </div>
    {second && <div style={{ position: "absolute", left: 0, top: 966, width: 1080, height: 954, overflow: "hidden" }}>
      <MediaLayer media={second} source={secondSource} duration={scene.duration}
        video={scene.secondary?.kind === "video"} />
    </div>}
  </AbsoluteFill>;
}

function OutroScene({ scene, plan, source }: { scene: EditScene; plan: InteriorPlan; source?: string }) {
  const data = plan.outro;
  const layout = plan.layout ?? {};
  if (!data) return null;
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, overflow: "hidden" }}>
    <MediaLayer media={data.media} source={source} duration={scene.duration} video={scene.kind === "video"} />
    {Boolean(data.phrase.trim() || data.brand) && <AbsoluteFill style={{ background: outroVeil }} />}
    <Fitted text={layout["outro-phrase"]} top={326} width={800} family={design.fonts.heading} />
    {data.brand && <>
      <div style={{ position: "absolute", left: titleX, top: 604, width: 216, height: 1, backgroundColor: theme.lines }} />
      <Fitted text={layout["outro-brand"]} top={634} width={500} family={design.fonts.metadata} />
    </>}
  </AbsoluteFill>;
}

export function InteriorShowcase({ plan, urls, safeZone }: VideoProps) {
  const data = plan.interior;
  const scenesById = new Map((data?.scenes ?? []).map((scene) => [scene.id, scene]));
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, color: theme.text }}>
    {plan.scenes.map((scene) => {
      const source = scene.assetId ? urls[scene.assetId] : undefined;
      const secondarySource = scene.secondary?.assetId ? urls[scene.secondary.assetId] : undefined;
      const body = scenesById.get(scene.id);
      return <Sequence key={scene.id} name={scene.label} from={scene.from} durationInFrames={scene.duration}>
        {scene.id === "interior-cover" && data?.cover ? <CoverScene scene={scene} plan={data} source={source} />
          : scene.id === "interior-outro" && data?.outro ? <OutroScene scene={scene} plan={data} source={source} />
            : body ? <BodyScene scene={scene} data={body} source={source} secondSource={secondarySource} /> : null}
      </Sequence>;
    })}
    <SafeZoneGuides mode={safeZone} />
    <VideoAudio plan={plan} urls={urls} />
  </AbsoluteFill>;
}
