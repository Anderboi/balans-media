import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, Img, Sequence, interpolate, useCurrentFrame } from "remotion";
import { editorialTheme as theme, editorialWipeFrames, type FittedText } from "../lib/video/editorial-plan";
import type { EditScene } from "../lib/video/edit-plan";
import type { VideoProps } from "./clay-story";
import { VideoAudio } from "./video-audio";

const motion = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) } as const;
const mono = { fontFamily: "IBM Plex Mono", fontSize: theme.mono, lineHeight: "32px", letterSpacing: "0.08em" };
const number = (value: number) => String(value).padStart(2, "0");

function Text({ text, top, family, delay = 0, accent = false }: {
  text?: FittedText; top: number; family: string; delay?: number; accent?: boolean;
}) {
  const frame = useCurrentFrame();
  if (!text?.lines.length) return null;
  return <div style={{ position: "absolute", top, left: theme.margin, width: theme.width, fontFamily: family,
    fontWeight: 400, fontSize: text.size, lineHeight: `${text.lineHeight}px`, color: family === "Inter" ? theme.muted : theme.text }}>
    {text.lines.map((line, index) => {
      const start = delay + 4 * index;
      const reveal = interpolate(frame, [start, start + 8], [1, 0], motion);
      const words = accent ? line.split(/(подборку)/iu) : [line];
      return <div key={index} style={{ overflow: "hidden", height: text.lineHeight }}>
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
  return <div style={{ position: "absolute", top, left: theme.margin, width: theme.width, display: "flex", gap: 12 }}>
    {Array.from({ length: count }, (_, step) => <div key={step} style={{ flex: 1, height: 3,
      background: step < index ? theme.text : theme.lines }}>
      {step === index && <div style={{ width: `${100 * Math.min(1, (frame + 1) / duration)}%`, height: 3, background: theme.accent }} />}
    </div>)}
  </div>;
}

function SceneMedia({ scene, source }: { scene: EditScene; source?: string }) {
  const frame = useCurrentFrame();
  const height = 1920 - theme.mediaY;
  const hidden = interpolate(frame, [0, scene.revealFrames ?? editorialWipeFrames], [height, 0], motion);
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

function IntroScene({ scene, source, layout, count }: SceneProps) {
  return <>
    <Text text={layout["intro-title"]} top={theme.top} family="Lora" />
    <Text text={layout["intro-subtitle"]} top={520} family="Inter" delay={8} />
    <Progress count={count} index={-1} duration={scene.duration} />
    <SceneMedia scene={scene} source={source} />
  </>;
}

function MaterialBoardScene({ scene, source, layout, count }: SceneProps) {
  return <>
    <Text text={layout["board-title"]} top={theme.top} family="Lora" />
    <Text text={layout["board-caption"]} top={520} family="Inter" delay={8} />
    <Progress count={count} index={-1} duration={scene.duration} />
    <SceneMedia scene={scene} source={source} />
  </>;
}

function MaterialScene({ scene, source, layout, count, index }: SceneProps & { index: number }) {
  const frame = useCurrentFrame();
  return <>
    <div style={{ ...mono, position: "absolute", top: theme.top, left: theme.margin, color: theme.muted,
      opacity: interpolate(frame, [4, 12], [0, 1], motion) }}>{number(index + 1)} / {number(count)}</div>
    <Text text={layout[scene.id]} top={316} family="Lora" delay={8} />
    <Text text={layout[`description-${scene.id}`]} top={456} family="Inter" delay={12} />
    <Progress count={count} index={index} duration={scene.duration} />
    <SceneMedia scene={scene} source={source} />
  </>;
}

function OutroScene({ scene, source, layout, items }: Omit<SceneProps, "count"> & { items: EditScene[] }) {
  return <>
    <Text text={layout["outro-title"]} top={theme.top} family="Lora" accent />
    <Text text={layout["outro-cta"]} top={478} family="Inter" delay={8} />
    <Progress count={items.length} index={items.length} duration={scene.duration} top={576} />
    <div style={{ position: "absolute", top: 600, left: theme.margin, width: 490 }}>
      {items.map((item, index) => {
        const fitted = layout[`index-${item.id}`];
        return <div key={item.id} style={{ borderTop: `1px solid ${theme.lines}`, height: 44, display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ ...mono, fontSize: 22, color: theme.muted }}>{number(index + 1)}</span>
          <span style={{ whiteSpace: "pre", fontFamily: "Inter", fontSize: fitted?.size, lineHeight: `${fitted?.lineHeight ?? 24}px` }}>
            {fitted?.lines.join("\n")}
          </span>
        </div>;
      })}
    </div>
    {source && <Img src={source} style={{ position: "absolute", left: 642, top: 600, width: 330, height: 550, objectFit: "contain", objectPosition: "top" }} />}
    <div style={{ position: "absolute", top: 1512, right: theme.margin, ...mono, color: theme.text }}>BALANS</div>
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
