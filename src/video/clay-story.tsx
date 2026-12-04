import { Audio, Video } from "@remotion/media";
import { AbsoluteFill, Img, interpolate, Sequence, useCurrentFrame } from "remotion";
import "@fontsource-variable/golos-text";
import "@fontsource/pt-serif/cyrillic-400.css";
import "@fontsource/pt-serif/latin-400.css";
import { audioVolume, type EditPlan, type EditScene } from "../lib/video/edit-plan";
import { brandingProfiles } from "../lib/video/model";

export type VideoProps = { plan: EditPlan; urls: Record<string, string> };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function SceneFrame({ scene, source, plan }: { scene: EditScene; source?: string; plan: EditPlan }) {
  const frame = useCurrentFrame();
  const brand = brandingProfiles[plan.brandingProfileId];
  const size = Math.min(plan.width, plan.height);
  const mediaStyle = {
    width: "100%", height: "100%", objectFit: scene.fit,
    objectPosition: `${scene.focusX}% ${scene.focusY}%`,
    transformOrigin: `${scene.focusX}% ${scene.focusY}%`,
  } as const;
  const opacity = scene.overlap ? interpolate(frame, [0, scene.overlap], [0, 1], clamp) : 1;
  const title = scene.title || (scene.from === 0 ? plan.title : "");
  const motion = interpolate(frame, [0, Math.min(15, scene.duration)], [size * 0.02, 0], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: brand.background, color: brand.text, opacity, overflow: "hidden" }}>
      {scene.kind === "video" && source && (
        <Video src={source} muted trimBefore={scene.trim} durationInFrames={scene.mediaFrames} loop={scene.loop} style={mediaStyle} />
      )}
      {scene.kind === "image" && source && (
        <Img src={source} style={{
          ...mediaStyle, transform: scene.zoom ? `scale(${interpolate(frame, [0, scene.duration], [1, 1.09], clamp)})` : undefined,
        }} />
      )}
      <div style={{
        position: "absolute", top: size * brand.inset, left: size * brand.inset, padding: `${size * 0.012}px ${size * 0.025}px`,
        backgroundColor: brand.background, fontFamily: brand.titleFont, fontSize: size * 0.036,
      }}>Balans</div>
      {title && (
        <div style={{
          position: "absolute", left: size * brand.inset, right: size * brand.inset, bottom: plan.height * 0.22,
          fontFamily: brand.titleFont, fontSize: size * 0.067, lineHeight: 1.12,
          padding: size * 0.033, backgroundColor: brand.background, transform: `translateY(${motion}px)`,
          overflowWrap: "anywhere",
        }}>{title}</div>
      )}
    </AbsoluteFill>
  );
}

export function ClayStory({ plan, urls }: VideoProps) {
  const frame = useCurrentFrame();
  const brand = brandingProfiles[plan.brandingProfileId];
  const width = Math.min(plan.width, plan.height);
  const caption = plan.captions.find(({ from, to }) => from <= frame && frame < to);
  const narration = plan.audio.find((track) => track.role === "narration");

  return (
    <AbsoluteFill style={{ backgroundColor: brand.background }}>
      {plan.scenes.map((scene) => (
        <Sequence key={scene.id} name={scene.title || "Сцена"} from={scene.from} durationInFrames={scene.duration}>
          <SceneFrame scene={scene} source={scene.assetId ? urls[scene.assetId] : undefined} plan={plan} />
        </Sequence>
      ))}
      {plan.audio.map((track) => urls[track.assetId] && (
        <Sequence key={track.role} name={track.role === "music" ? "Музыка" : "Озвучка"}
          from={track.from} durationInFrames={track.duration} layout="none">
          <Audio src={urls[track.assetId]} volume={audioVolume(track, frame, narration)} />
        </Sequence>
      ))}
      {caption && <div style={{
        position: "absolute", left: width * brand.inset, right: width * brand.inset, bottom: plan.height * 0.075,
        textAlign: "center", backgroundColor: brand.background, color: brand.accent,
        font: `500 ${width * 0.039}px/1.18 ${brand.font}`, padding: width * 0.019, whiteSpace: "pre-wrap",
      }}>{caption.text}</div>}
    </AbsoluteFill>
  );
}
