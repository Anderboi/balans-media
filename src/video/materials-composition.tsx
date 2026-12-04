import { Video } from "@remotion/media";
import { AbsoluteFill, Freeze, Img, interpolate, Sequence, useCurrentFrame } from "remotion";
import "@fontsource-variable/golos-text";
import type { EditScene } from "../lib/video/edit-plan";
import { brandingProfiles } from "../lib/video/model";
import type { VideoProps } from "./clay-story";
import { VideoAudio } from "./video-audio";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const backdrop = "#24211e";

function MaterialsFrame({ scene, source }: { scene: EditScene; source: string }) {
  const frame = useCurrentFrame();
  const scale = scene.scale ? interpolate(frame, [0, Math.max(1, scene.duration - 1)], [...scene.scale], clamp) : 1;
  const opacity = scene.overlap ? interpolate(frame, [0, scene.overlap], [0, 1], clamp) : 1;
  const matte = scene.id.startsWith("sample-") ? "#e8e2d9" : backdrop;

  return <AbsoluteFill style={{ overflow: "hidden", opacity, backgroundColor: matte }}>
    <AbsoluteFill style={{ transform: `scale(${scale})`, filter: "saturate(0.96) sepia(0.04)" }}>
      {scene.kind === "video"
        ? <Freeze active={frame >= scene.mediaFrames} frame={scene.mediaFrames - 1}>
            <Video src={source} muted objectFit={scene.fit} style={{ width: "100%", height: "100%" }} />
          </Freeze>
        : <Img src={source} style={{ width: "100%", height: "100%", objectFit: scene.fit, objectPosition: "center" }} />}
    </AbsoluteFill>
  </AbsoluteFill>;
}

export function MaterialsComposition({ plan, urls }: VideoProps) {
  const frame = useCurrentFrame();
  const active = plan.scenes.find(({ from, duration, title }) => title && frame >= from && frame < from + duration);
  const hook = frame < (plan.hookUntil ?? 0);
  const title = hook ? plan.title : active?.title;
  const caption = plan.captions.find(({ from, to }) => from <= frame && frame < to);
  const dark = !hook && plan.titleTone === "dark";
  const color = dark ? "#24211e" : "#fffaf1";
  const gradient = dark ? "rgba(255,249,239,.72)" : "rgba(18,15,12,.65)";
  const brand = brandingProfiles[plan.brandingProfileId];

  return <AbsoluteFill style={{ backgroundColor: backdrop, fontFamily: brand.font, color }}>
    {plan.scenes.map((scene) => {
      const source = scene.assetId && urls[scene.assetId];
      return source && <Sequence key={scene.id} name={scene.label} from={scene.from} durationInFrames={scene.duration}>
        <MaterialsFrame scene={scene} source={source} />
      </Sequence>;
    })}
    {title && <>
      <AbsoluteFill style={{ background: hook ? `radial-gradient(ellipse at center, ${gradient}, transparent 75%)`
        : `linear-gradient(to top, ${gradient}, transparent 39%)` }} />
      <div style={{
        position: "absolute", left: "13%", right: "15%", textAlign: "center", overflowWrap: "anywhere", textWrap: "balance",
        ...(hook ? { top: "50%", transform: "translateY(-50%)", fontSize: 75, fontWeight: 600, lineHeight: 1.08 }
          : { bottom: "21%", fontSize: 48, fontWeight: 500, lineHeight: 1.15 }),
      }}>{title}</div>
    </>}
    {caption && <div style={{
      position: "absolute", left: "13%", right: "15%", bottom: "13%", textAlign: "center",
      color: "#fffaf1", fontSize: 36, backgroundColor: "rgba(18,15,12,.68)", whiteSpace: "pre-wrap",
    }}>{caption.text}</div>}
    <VideoAudio plan={plan} urls={urls} />
  </AbsoluteFill>;
}
