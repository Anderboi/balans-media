import { Audio } from "@remotion/media";
import { Sequence, useCurrentFrame } from "remotion";
import { audioVolume, type EditPlan } from "../lib/video/edit-plan";

export function VideoAudio({ plan, urls }: { plan: EditPlan; urls: Record<string, string> }) {
  const frame = useCurrentFrame();
  const narration = plan.audio.find((track) => track.role === "narration");
  return plan.audio.map((track) => urls[track.assetId] && (
    <Sequence key={`${track.role}-${track.from}-${track.assetId}`}
      name={track.label ?? (track.role === "music" ? "Музыка" : "Озвучка")}
      from={track.from} durationInFrames={track.duration} layout="none">
      <Audio src={urls[track.assetId]} trimBefore={track.trim} volume={audioVolume(track, frame, narration)} />
    </Sequence>
  ));
}
