import { useState } from "react";
import type { EditPlan } from "@/lib/video/edit-plan";

type Segment = { id: string | number; from: number; to: number; title: string };
const seconds = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

export function VideoTimeline({ plan, onSeek }: { plan: EditPlan; onSeek?: (frame: number) => void }) {
  const [selected, setSelected] = useState<{ plan: EditPlan; id: string; segment: Segment }>();
  const selection = selected?.plan === plan ? selected : undefined;
  const duration = plan.duration / plan.fps;
  const hook = plan.hookUntil ?? 0;
  const title = plan.title.trim();
  const ticksEvery = [1, 2, 5, 10, 15, 30, 60].find((step) => duration <= 8 * step) ?? 60;
  const ticks = Array.from({ length: Math.ceil(duration / ticksEvery) }, (_, index) => index * ticksEvery)
    .filter((tick) => tick === 0 || tick <= duration * 0.93);
  const percent = (frame: number) => `${frame / plan.duration * 100}%`;
  const timeRange = (from: number, to: number) => `${seconds.format(from / plan.fps)}–${seconds.format(to / plan.fps)} с`;
  const scenes = plan.scenes.flatMap((scene, index) => scene.from < hook ? [] : [{
    id: scene.id, from: scene.from, to: scene.from + scene.duration, title: scene.label || scene.title || `Сцена ${index + 1}`,
  }]);
  const titles = plan.scenes.flatMap((scene, index) => {
    const text = scene.title || (index === 0 && !hook ? title : "");
    return text ? [{ id: scene.id, from: scene.from, to: scene.from + scene.duration, title: text }] : [];
  });
  const lanes = [
    { id: "scenes", label: "Сцены", segments: [...(hook ? [{ id: "hook", from: 0, to: hook, title: plan.materialsV2 ? "Интерьер и хук" : "Тизер" }] : []), ...scenes] },
    { id: "transitions", label: "Переходы", segments: plan.scenes.filter((scene) => scene.overlap || scene.revealFrames).map((scene) => ({
      id: scene.id, from: scene.transitionFrom ?? scene.from, to: (scene.transitionFrom ?? scene.from) + (scene.revealFrames ?? scene.overlap),
      title: scene.revealFrames ? "Шторка" : "Растворение",
    })) },
    { id: "titles", label: "Титры", segments: [...(hook && title ? [{ id: "hook", from: 0, to: hook, title }] : []), ...titles] },
    { id: "captions", label: "Субтитры", segments: plan.captions.map((caption, index) => ({ ...caption, id: index, title: caption.text })) },
    ...([["narration", "Озвучка"], ["music", "Музыка"], ["sfx", "Звуки"]] as const).map(([role, label]) => ({
      id: role, label, segments: plan.audio.filter((track) => track.role === role)
        .map((track, index) => ({ id: index, from: track.from, to: track.from + track.duration, title: track.label ?? label })),
    })),
  ];

  return <section className="work-section montage-timeline" aria-labelledby="video-timeline">
    <div className="section-heading"><h2 id="video-timeline">Таймлайн</h2><span>{seconds.format(duration)} с</span></div>
    <div className="montage-timeline-scroll" role="region" aria-label="Шкала и дорожки" tabIndex={0}>
      <div className="montage-timeline-grid">
        <div className="montage-lane" aria-hidden="true">
          <div className="montage-ruler">
            {ticks.map((tick) => <span key={tick} style={{ left: percent(tick * plan.fps) }}>{tick} с</span>)}
          </div>
        </div>
        {lanes.filter(({ segments }) => segments.length).map(({ id, label, segments }) => (
          <div className="montage-lane" key={id}>
            <span>{label}</span>
            <div role="group" aria-label={label} className="montage-track" data-lane={id}>
              {segments.map((segment) => {
                const key = `${id}-${segment.id}`;
                const description = `${segment.title}, ${timeRange(segment.from, segment.to)}`;
                return <button type="button" key={key} aria-pressed={selection?.id === key} aria-label={description} title={description}
                  className="montage-segment" style={{ left: percent(segment.from), width: percent(segment.to - segment.from) }}
                  onClick={() => { setSelected({ plan, id: key, segment }); onSeek?.(segment.from); }}>
                  <span>{segment.title}</span>
                </button>;
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
    {selection && <p className="montage-timeline-selection" role="status">
      <strong>{selection.segment.title}</strong> <span className="muted">{timeRange(selection.segment.from, selection.segment.to)}</span>
    </p>}
  </section>;
}
