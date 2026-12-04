import { Video } from "@remotion/media";
import { AbsoluteFill, Freeze, Img, interpolate, Sequence, useCurrentFrame } from "remotion";
import "@fontsource-variable/golos-text";
import "@fontsource/pt-sans/cyrillic-400.css";
import "@fontsource/pt-sans/latin-400.css";
import "@fontsource/pt-serif/cyrillic-400.css";
import "@fontsource/pt-serif/latin-400.css";
import "@fontsource-variable/rubik";
import "@fontsource-variable/montserrat";
import "@fontsource-variable/open-sans";
import "@fontsource-variable/cormorant";
import "@fontsource-variable/playfair-display";
import type { EditScene } from "../lib/video/edit-plan";
import { defaultMaterialsFonts, videoFonts } from "../lib/video/fonts";
import { brandingProfiles } from "../lib/video/model";
import type { VideoProps } from "./clay-story";
import { VideoAudio } from "./video-audio";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const backdrop = "#24211e";

function MaterialsFrame({ scene, source }: { scene: EditScene; source: string }) {
  const frame = useCurrentFrame();
  const scale = scene.scale ? interpolate(frame, [0, Math.max(1, scene.duration - 1)], [...scene.scale], clamp) : 1;
  const opacity = scene.overlap ? interpolate(frame, [0, scene.overlap], [0, 1], clamp) : 1;
  return <AbsoluteFill style={{ overflow: "hidden", opacity, backgroundColor: backdrop }}>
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
  const title = hook ? plan.title.trim() : active?.title;
  const caption = plan.captions.find(({ from, to }) => from <= frame && frame < to);
  const dark = !hook && plan.titleTone === "dark";
  const color = dark ? "#24211e" : "#fffaf1";
  const brand = brandingProfiles[plan.brandingProfileId];
  const fonts = plan.fonts ?? defaultMaterialsFonts;
  const introFont = videoFonts[fonts.intro];
  const labelFont = videoFonts[fonts.labels];
  const reveal = interpolate(frame, [0, Math.round(plan.fps * 0.18)], [0, 1], clamp);

  return <AbsoluteFill style={{ backgroundColor: backdrop, fontFamily: brand.font, color }}>
    {plan.scenes.map((scene) => {
      const source = scene.assetId && urls[scene.assetId];
      return source && <Sequence key={scene.id} name={scene.label} from={scene.from} durationInFrames={scene.duration}>
        <MaterialsFrame scene={scene} source={source} />
      </Sequence>;
    })}
    {title && hook && <>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 42%, rgba(27,21,16,.63), transparent 65%)" }} />
      <div style={{
        position: "absolute", left: "12%", right: "14%", top: "43%", transform: `translateY(calc(-50% + ${10 * (1 - reveal)}px))`,
        color: "#fffaf1", fontFamily: `"${introFont.family}", ${brand.titleFont}`, fontWeight: 400,
        fontSize: title.length > 64 ? 70 : 96, lineHeight: 1.04,
        letterSpacing: "-0.025em", textAlign: "center", textWrap: "balance", whiteSpace: "pre-line", overflowWrap: "anywhere",
        opacity: 0.5 + 0.5 * reveal, textShadow: "0 3px 24px rgba(21,16,12,.3)",
      }}>{title}</div>
    </>}
    {title && !hook && <div style={{
      position: "absolute", left: "13%", right: "15%", bottom: "20%", fontSize: 45,
      fontFamily: `"${labelFont.family}", ${brand.font}`, fontWeight: labelFont.captionWeight, lineHeight: 1.15,
      textAlign: "center", textWrap: "balance", overflowWrap: "anywhere",
      textShadow: dark ? "0 1px 12px rgba(255,249,239,.44)" : "0 2px 14px rgba(24,18,14,.75)",
    }}>{title}</div>}
    {caption && <div style={{
      position: "absolute", left: "13%", right: "15%", bottom: "13%", textAlign: "center",
      color: "#fffaf1", fontSize: 36, backgroundColor: "rgba(18,15,12,.68)", whiteSpace: "pre-wrap",
    }}>{caption.text}</div>}
    <VideoAudio plan={plan} urls={urls} />
  </AbsoluteFill>;
}
