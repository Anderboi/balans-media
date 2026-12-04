import type { EditPlan } from "@/lib/video/edit-plan";

export function VideoTimeline({ plan }: { plan: EditPlan }) {
  const scenes = plan.scenes.map((scene, index) => ({
    id: scene.id, from: scene.from, to: scene.from + scene.duration, title: scene.label || scene.title || `Сцена ${index + 1}`,
  }));
  const lanes = [
    { label: "Сцены", segments: scenes },
    { label: "Переходы", segments: plan.scenes.filter((scene) => scene.overlap).map((scene) => ({
      id: scene.id, from: scene.from, to: scene.from + scene.overlap, title: "Растворение",
    })) },
    { label: "Титры", segments: [
      ...(plan.hookUntil && plan.title ? [{ id: "hook", from: 0, to: plan.hookUntil, title: plan.title }] : []),
      ...scenes.filter((_, index) => plan.scenes[index].title || !plan.hookUntil && index === 0 && plan.title),
    ] },
    { label: "Субтитры", segments: plan.captions.map((caption, index) => ({ ...caption, id: index, title: caption.text })) },
    ...(["narration", "music"] as const).map((role) => ({
      label: role === "narration" ? "Озвучка" : "Музыка", segments: plan.audio.filter((track) => track.role === role)
        .map((track) => ({ id: role, from: track.from, to: track.from + track.duration, title: role === "music" ? "Музыка" : "Озвучка" })),
    })),
  ];

  return <section className="work-section" aria-labelledby="video-timeline">
    <div className="section-heading"><h2 id="video-timeline">Таймлайн</h2><span>{(plan.duration / plan.fps).toFixed(1)} с</span></div>
    {lanes.filter(({ segments }) => segments.length).map(({ label, segments }) => (
      <div className="montage-lane" key={label}>
        <span>{label}</span>
        <div aria-label={label} className="montage-track">
          {segments.map(({ id, from, to, title }) => (
            <span key={id} style={{ left: `${from / plan.duration * 100}%`, width: `${(to - from) / plan.duration * 100}%` }}
              title={`${title}: ${from}–${to - 1} кадр`}>{title}</span>
          ))}
        </div>
      </div>
    ))}
  </section>;
}
