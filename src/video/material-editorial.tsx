import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, Img, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { ReactNode } from "react";
import { editorialTheme as theme, editorialWipeFrames, type FittedText } from "../lib/video/editorial-plan";
import { motionDesign as design } from "../lib/video/motion-design";
import type { EditScene } from "../lib/video/edit-plan";
import type { VideoProps } from "./clay-story";
import { VideoAudio } from "./video-audio";

const motion = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) } as const;
const { heading, body, metadata } = design.fonts;
const mono = { fontFamily: metadata, fontSize: theme.mono, lineHeight: `${design.text.monoLine}px`, letterSpacing: design.text.monoSpacing };
const number = (value: number) => String(value).padStart(2, "0");

function entranceFrame(frame: number, duration?: number) {
  if (duration === undefined) return frame;
  return duration === 1 ? 24 : frame * Math.max(1, 24 / (duration - 1));
}

export function Text({ text, top, family, delay = 0, accent = false, entranceDuration, linePadding = 0 }: {
  text?: FittedText; top: number; family: string; delay?: number; accent?: boolean; entranceDuration?: number; linePadding?: number;
}) {
  const frame = entranceFrame(useCurrentFrame(), entranceDuration);
  if (!text?.lines.length) return null;
  return <div style={{ position: "absolute", top, left: theme.margin, width: theme.width, fontFamily: family,
    fontWeight: 400, fontSize: text.size, lineHeight: `${text.lineHeight}px`, color: family === body ? theme.muted : theme.text }}>
    {text.lines.map((line, index) => {
      const start = delay + 4 * index;
      const reveal = interpolate(frame, [start, start + 8], [1, 0], motion);
      const words = accent ? line.split(/(подборку)/iu) : [line];
      return <div key={index} style={{ overflow: "hidden", height: text.lineHeight + linePadding }}>
        <div style={{ transform: `translateY(${reveal * 100}%)`, whiteSpace: "pre" }}>
          {words.map((word, part) => /^подборку$/iu.test(word) && accent
            ? <em key={part} style={{ color: theme.accent }}>{word}</em> : word)}
        </div>
      </div>;
    })}
  </div>;
}

function Progress({ count, index, duration, top = theme.progressY }: { count: number; index: number; duration: number; top?: number }) {
  const frame = useCurrentFrame();
  return <div style={{ position: "absolute", top, left: theme.margin, width: theme.width, display: "flex", gap: design.progress.gap }}>
    {Array.from({ length: count }, (_, step) => <div key={step} style={{ flex: 1, height: design.progress.height,
      background: step < index ? theme.text : theme.lines }}>
      {step === index && <div style={{ width: `${100 * Math.min(1, (frame + 1) / duration)}%`, height: design.progress.height, background: theme.accent }} />}
    </div>)}
  </div>;
}

function SceneMedia({ scene, source }: { scene: EditScene; source?: string }) {
  const frame = useCurrentFrame();
  const height = 1920 - theme.mediaY;
  const revealFrames = scene.revealFrames ?? editorialWipeFrames;
  const hidden = revealFrames > 0 ? interpolate(frame, [0, revealFrames], [height, 0], motion) : 0;
  const scale = interpolate(frame, [0, scene.duration - 1], [...(scene.scale ?? [1, 1])], motion);
  const position = `${scene.focusX}% ${scene.focusY}%`;
  const style = { width: "100%", height: "100%", objectFit: scene.fit, objectPosition: position };
  if (!source) return null;
  return <div style={{ position: "absolute", left: 0, right: 0, top: theme.mediaY + hidden, bottom: 0, overflow: "hidden" }}>
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height, overflow: "hidden" }}>
      <div style={{ width: "100%", height, transform: `scale(${scale})`, transformOrigin: position }}>
        {scene.kind === "video"
          ? <Video src={source} trimBefore={scene.trim} trimAfter={scene.trim + scene.duration}
            objectFit={scene.fit} muted={!scene.volume} volume={scene.volume ?? 0} style={style} />
          : <Img src={source} style={style} />}
      </div>
    </div>
  </div>;
}

type SceneProps = { scene: EditScene; source?: string; layout: Record<string, FittedText>; count: number };

export function IntroScene({ scene, source, layout, count }: SceneProps) {
  return <>
    <Text text={layout["intro-title"]} top={theme.top} family={heading} />
    <Text text={layout["intro-subtitle"]} top={design.text.subtitleY} family={body} delay={8} />
    <Progress count={count} index={-1} duration={scene.duration} />
    <SceneMedia scene={scene} source={source} />
  </>;
}

function MaterialBoardScene({ scene, source, layout, count }: SceneProps) {
  return <>
    <Text text={layout["board-title"]} top={theme.top} family={heading} />
    <Text text={layout["board-caption"]} top={design.text.subtitleY} family={body} delay={8} />
    <Progress count={count} index={-1} duration={scene.duration} />
    <SceneMedia scene={scene} source={source} />
  </>;
}

export function MaterialEditorialLayout({ title, description, media, count, index, duration, compressEntrance = false }: {
  title?: FittedText; description?: FittedText; media: ReactNode; count: number; index: number; duration: number; compressEntrance?: boolean;
}) {
  const entranceDuration = compressEntrance ? duration : undefined;
  const frame = entranceFrame(useCurrentFrame(), entranceDuration);
  return <>
    <div style={{ ...mono, position: "absolute", top: theme.top, left: theme.margin, color: theme.muted,
      opacity: interpolate(frame, [4, 12], [0, 1], motion) }}>{number(index + 1)} / {number(count)}</div>
    <Text text={title} top={design.text.materialTitleY} family={heading} delay={8} entranceDuration={entranceDuration} />
    <Text text={description} top={design.text.materialDescriptionY} family={body} delay={12} entranceDuration={entranceDuration} />
    <Progress count={count} index={index} duration={duration} />
    {media}
  </>;
}

export function MaterialScene({ scene, source, layout, count, index }: SceneProps & { index: number }) {
  return <MaterialEditorialLayout title={layout[scene.id]} description={layout[`description-${scene.id}`]}
    count={count} index={index} duration={scene.duration} media={<SceneMedia scene={scene} source={source} />} />;
}

function OutroScene({ scene, source, layout, items }: Omit<SceneProps, "count"> & { items: EditScene[] }) {
  return <>
    <Text text={layout["outro-title"]} top={theme.top} family={heading} accent />
    <Text text={layout["outro-cta"]} top={design.outro.ctaY} family={body} delay={8} />
    <Progress count={items.length} index={items.length} duration={scene.duration} top={design.outro.progressY} />
    <div style={{ position: "absolute", top: design.outro.indexY, left: theme.margin, width: design.outro.indexWidth }}>
      {items.map((item, index) => {
        const fitted = layout[`index-${item.id}`];
        return <div key={item.id} style={{ borderTop: `1px solid ${theme.lines}`, height: design.outro.row, display: "flex", alignItems: "center", gap: design.outro.rowGap }}>
          <span style={{ ...mono, fontSize: design.outro.number, color: theme.muted }}>{number(index + 1)}</span>
          <span style={{ whiteSpace: "pre", fontFamily: body, fontSize: fitted?.size, lineHeight: `${fitted?.lineHeight ?? 24}px` }}>
            {fitted?.lines.join("\n")}
          </span>
        </div>;
      })}
    </div>
    {source && <Img src={source} style={{ position: "absolute", left: design.outro.thumbnailX, top: design.outro.indexY, width: design.outro.thumbnailWidth,
      height: design.outro.thumbnailHeight, objectFit: "contain", objectPosition: "top" }} />}
    <div style={{ position: "absolute", top: design.outro.markY, right: theme.margin, ...mono, color: theme.text }}>BALANS</div>
  </>;
}

export function MaterialEditorial({ plan, urls }: VideoProps) {
  const layout = plan.editorial?.layout ?? {};
  const items = plan.scenes.slice(2, -1);
  const board = plan.scenes[1];
  return <AbsoluteFill style={{ backgroundColor: theme.canvas, color: theme.text }}>
    {plan.scenes.map((scene, index) => {
      const source = scene.assetId ? urls[scene.assetId] : undefined;
      const props = { scene, source, layout, count: items.length };
      return <Sequence key={scene.id} name={scene.label} from={scene.from} durationInFrames={scene.duration}>
        {scene.id === "editorial-intro" ? <IntroScene {...props} />
          : scene.id === "editorial-board" ? <MaterialBoardScene {...props} />
            : scene.id === "editorial-outro" ? <OutroScene {...props} source={board?.assetId ? urls[board.assetId] : undefined} items={items} />
              : <MaterialScene {...props} index={index - 2} />}
      </Sequence>;
    })}
    <VideoAudio plan={plan} urls={urls} />
  </AbsoluteFill>;
}
