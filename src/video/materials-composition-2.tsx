import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, Freeze, Img, Sequence, interpolate, useCurrentFrame } from "remotion";
import type { CSSProperties } from "react";
import "@fontsource/ibm-plex-mono/latin-400.css";
import { defaultMaterialsFonts, videoFonts } from "../lib/video/fonts";
import type { EditScene } from "../lib/video/edit-plan";
import { materialsSafeZone as safe, materialsV2Timing as timing, type MaterialsV2Plan } from "../lib/video/materials-v2";
import type { VideoProps } from "./clay-story";
import { VideoAudio } from "./video-audio";

const ink = "#201F1B";
const paper = "#F3F0E8";
const accent = "#9B4D35";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const textEase = Easing.bezier(0.22, 1, 0.36, 1);
const zoomEase = Easing.bezier(0.65, 0, 0.35, 1);
const fill: CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
const range = (frame: number, start: number, end: number, easing = Easing.linear) =>
  interpolate(frame, [start, end], [0, 1], { ...clamp, easing });

function Room({ scene, source, transform, hold }: { scene: EditScene; source: string; transform?: string; hold?: number }) {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ transform }}>
    {scene.kind === "video" ? <Freeze active={hold !== undefined || frame >= scene.mediaFrames}
      frame={hold === undefined ? scene.mediaFrames - 1 : Math.min(hold, scene.mediaFrames - 1)}>
      <Video src={source} muted objectFit="cover" style={fill} />
    </Freeze> : <Img src={source} style={fill} />}
  </AbsoluteFill>;
}

function Hook({ room, source, title, family }: { room: EditScene; source: string; title: string; family: string }) {
  const frame = useCurrentFrame();
  const show = range(frame, 3, 9, textEase) * (1 - range(frame, 33, 36));
  const size = title.length > 55 ? 68 : 96;
  return <>
    <Room scene={room} source={source} transform={`scale(${1 + 0.05 * range(frame, 0, 35)})`} />
    {frame >= 3 && title && <>
      <AbsoluteFill style={{ height: 760, opacity: show,
        background: "linear-gradient(to bottom, #F3F0E8, rgba(243,240,232,.91) 76%, transparent)" }} />
      <div style={{
        position: "absolute", left: safe.left, width: safe.width, top: 300, opacity: show,
        fontFamily: family, fontSize: size, lineHeight: 1.06, fontWeight: 400, whiteSpace: "pre-line",
        overflowWrap: "anywhere", maxHeight: 325, overflow: "hidden",
        transform: `translateY(${16 * (1 - show)}px)`,
      }}>{title}</div>
    </>}
  </>;
}

function Reveal({ room, roomSource, boardSource }: { room: EditScene; roomSource: string; boardSource: string }) {
  const frame = useCurrentFrame();
  return <>
    <Room scene={room} source={roomSource} transform="scale(1.05)" hold={35} />
    <Img src={boardSource} style={{ ...fill, opacity: range(frame, 0, 12),
      transform: `scale(${1.12 - 0.12 * range(frame, 0, 35, zoomEase)})` }} />
  </>;
}

function MaterialShot({ room, roomSource, source, sample, match }: {
  room: EditScene; roomSource: string; source: string; sample: MaterialsV2Plan["samples"][number]; match: boolean;
}) {
  const frame = useCurrentFrame();
  const endCut = timing.cut + timing.dissolve;
  const opacity = match ? range(frame, timing.cut, endCut) : 1;
  const { x, y, zoom } = sample.focus;
  const progress = range(frame, 0, endCut, zoomEase);
  const scale = 1 + (zoom - 1) * progress;
  const pan = (focus: number, size: number) => {
    const edge = (scale - 1) * size / 2;
    return Math.max(-edge, Math.min(edge, (0.5 - focus) * size * scale * progress));
  };
  const swatchScale = match && frame < endCut ? 1.08 - 0.08 * opacity : 1 + 0.03 * range(frame, match ? endCut : 0, 35);
  return <>
    {match && frame < endCut && <Room scene={room} source={roomSource} hold={0}
      transform={`translate(${pan(x, 1080)}px,${pan(y, 1920)}px) scale(${scale})`} />}
    <AbsoluteFill style={{ backgroundColor: paper, opacity }}>
      <Img src={source} style={sample.cutout ? {
        position: "absolute", width: 640, height: 640, left: 220, top: 460, objectFit: "contain",
        transform: `scale(${swatchScale})`,
      } : { ...fill, transform: `translateY(-180px) scale(${1.2 * swatchScale})` }} />
    </AbsoluteFill>
  </>;
}

function MaterialPlate({ frame, samples, family, weight }: {
  frame: number; samples: MaterialsV2Plan["samples"]; family: string; weight: number;
}) {
  const elapsed = frame - timing.hook - timing.reveal;
  if (elapsed < 0 || elapsed >= samples.length * timing.sample) return null;
  const index = Math.floor(elapsed / timing.sample);
  const blend = index ? range(elapsed % timing.sample, 0, 6, textEase) : 1;
  const count = (n: number) => String(n).padStart(2, "0");
  function body(sampleIndex: number, opacity: number) {
    const { name, use } = samples[sampleIndex];
    return <div key={sampleIndex} style={{ gridArea: "1 / 1", opacity, overflowWrap: "anywhere" }}>
      <div style={{ fontFamily: "IBM Plex Mono, monospace", color: "#706A60", fontSize: 30, lineHeight: "36px" }}>
        {count(sampleIndex + 1)}/{count(samples.length)}
      </div>
      <div style={{ fontSize: name.length > 34 ? 42 : 56, lineHeight: "64px", fontWeight: weight,
        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</div>
      {use && <div style={{ fontSize: use.length > 42 ? 36 : 40, lineHeight: "48px", whiteSpace: "nowrap",
        overflow: "hidden", textOverflow: "ellipsis" }}>{use}</div>}
    </div>;
  }
  return <div style={{
    position: "absolute", left: safe.left, top: 1150, width: 800, padding: "24px 32px",
    boxSizing: "content-box", borderRadius: 6, backgroundColor: "rgba(250,248,243,.96)", fontFamily: family,
    display: "grid", minHeight: 148,
  }}>
    {blend < 1 && body(index - 1, 1 - blend)}
    {body(index, blend)}
  </div>;
}

function Palette({ frame, source, data, family, weight }: {
  frame: number; source: string; data: MaterialsV2Plan; family: string; weight: number;
}) {
  const move = range(frame, 0, 16, zoomEase);
  const text = range(frame, 16, 22, textEase);
  return <AbsoluteFill style={{ backgroundColor: paper, fontFamily: family }}>
    <Img src={source} style={{ position: "absolute", objectFit: "cover",
      width: 1080 - 652 * move, height: 1920 - 1160 * move, left: 326 * move, top: 360 * move }} />
    {data.cta && <div style={{ position: "absolute", left: safe.left, width: safe.width, top: 280, opacity: text,
      fontWeight: weight, fontSize: data.cta.length > 29 ? 40 : 52, lineHeight: "60px", whiteSpace: "nowrap",
      overflow: "hidden", textOverflow: "ellipsis", textDecoration: `underline 4px ${accent}`, textUnderlineOffset: 8 }}>
      {data.cta}
    </div>}
    {data.studio && <div style={{ position: "absolute", left: safe.left, top: 386, width: 190, opacity: text,
      fontSize: 36, fontWeight: weight, overflowWrap: "anywhere", maxHeight: 220, overflow: "hidden" }}>{data.studio}</div>}
    <div style={{ position: "absolute", left: safe.left, width: safe.width, top: 1138, opacity: text,
      display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 28px", fontSize: 40, lineHeight: "48px", fontWeight: weight }}>
      {data.samples.map(({ id, name }, index) => <div key={id} style={{ minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
        <span style={{ color: accent, marginRight: 12 }}>{index + 1}.</span>{name}
      </div>)}
    </div>
  </AbsoluteFill>;
}

function PaletteScene(props: Omit<Parameters<typeof Palette>[0], "frame">) {
  return <Palette {...props} frame={useCurrentFrame()} />;
}

function Loop({ room, roomSource, ...palette }: Parameters<typeof PaletteScene>[0] & { room: EditScene; roomSource: string }) {
  const blend = range(useCurrentFrame(), 0, timing.loop - 1, zoomEase);
  return <>
    <Palette {...palette} frame={timing.card - 1} />
    <AbsoluteFill style={{ opacity: blend }}><Room scene={room} source={roomSource} hold={0} /></AbsoluteFill>
  </>;
}

export function MaterialsComposition2({ plan, urls, showSafeZone }: VideoProps) {
  const frame = useCurrentFrame();
  const data = plan.materialsV2;
  const room = plan.scenes.find(({ id }) => id === "v2-hook");
  const board = plan.scenes.find(({ id }) => id === "v2-reveal");
  const roomSource = room?.assetId && urls[room.assetId];
  const boardSource = board?.assetId && urls[board.assetId];
  const fonts = plan.fonts ?? defaultMaterialsFonts;
  const labels = videoFonts[fonts.labels];
  const family = `"${labels.family}", Arial, sans-serif`;
  const palette = data && boardSource ? { source: boardSource, data, family, weight: labels.captionWeight } : null;
  return <AbsoluteFill style={{ backgroundColor: paper, color: ink, overflow: "hidden" }}>
    {room && roomSource && boardSource && data && palette && plan.scenes.map((scene) => {
      const sample = data.samples.find(({ id }) => id === scene.id);
      const source = scene.assetId && urls[scene.assetId];
      return <Sequence key={scene.id} name={scene.label} from={scene.from} durationInFrames={scene.duration}>
        {scene.id === "v2-hook" && <Hook room={room} source={roomSource} title={plan.title.trim()}
          family={`"${videoFonts[fonts.intro].family}", Georgia, serif`} />}
        {scene.id === "v2-reveal" && <Reveal room={room} roomSource={roomSource} boardSource={boardSource} />}
        {sample && source && <MaterialShot room={room} roomSource={roomSource} source={source} sample={sample} match={data.mode === "matchcut"} />}
        {scene.id === "v2-card" && <PaletteScene {...palette} />}
        {scene.id === "v2-loop" && <Loop {...palette} room={room} roomSource={roomSource} />}
      </Sequence>;
    })}
    {data && <MaterialPlate frame={frame} samples={data.samples} family={family} weight={labels.captionWeight} />}
    {showSafeZone && <div style={{ position: "absolute", ...safe, boxSizing: "border-box", border: `4px dashed ${accent}`,
      backgroundColor: "rgba(155,77,53,.07)", pointerEvents: "none" }} />}
    <VideoAudio plan={plan} urls={urls} />
  </AbsoluteFill>;
}
