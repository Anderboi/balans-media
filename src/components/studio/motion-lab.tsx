"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { saveMotionApproval } from "@/app/studio/template-actions";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CaptionInputs } from "@/components/studio/caption-inputs";
import { inspectVideoAsset, videoAccept } from "@/lib/video/browser-assets";
import type { EditPlan } from "@/lib/video/edit-plan";
import { approvalKey, readApproval, subscribeApprovals, writeApproval, type ApprovalEntry } from "@/lib/video/scene-approvals";
import type { ApprovalMap } from "@/lib/video/video-template";
import { demoAssets, demoScene, demoScenes, demoUrls } from "@/lib/video/scene-demo";
import { compileSceneTimeline } from "@/lib/video/scene-plan";
import { layouts, mediaDefinitions, motions, sceneFormat, statuses, textDefinitions, themes, transitions,
  type LayoutId, type MotionId, type SceneSpec } from "@/lib/video/scene-registry";
import { browserRenderProvider } from "@/video/browser-renderer";
import { videoComposition, videoDimensions } from "@/video/registry";
import { prepareSceneTypography } from "@/video/scene-typography";
import styles from "./motion-lab.module.css";

type Category = "layouts" | "motion" | "transitions" | "themes";
const categories: Record<Category, string> = { layouts: "Макеты", motion: "Движение", transitions: "Переходы", themes: "Темы" };
const messageOf = (error: unknown) => error instanceof Error ? error.message : "Не удалось выполнить действие.";

function RegistryStatus({ userId, id, label, entry, onError, approvals }: {
  userId: string; id: string; label: string; entry: ApprovalEntry; onError: (message: string) => void; approvals: ApprovalMap;
}) {
  const key = approvalKey(userId, id, entry.version);
  const local = useSyncExternalStore(subscribeApprovals, () => readApproval(key, entry.status), () => entry.status);
  const [saved, setSaved] = useState<ApprovalMap[string]>();
  const [pending, setPending] = useState(false);
  const status = userId === "local" ? local : saved ?? approvals[`${id}:v${entry.version}`] ?? entry.status;
  return <label className={styles.label}>{label} · v{entry.version}
    <select value={status} disabled={pending} aria-label={`Статус ${label}`} onChange={async (event) => {
      const next = event.target.value;
      try {
        if (userId === "local") writeApproval(key, next);
        else {
          setPending(true);
          const result = await saveMotionApproval(userId, `${id}:v${entry.version}`, next);
          if (result.error) onError(result.error);
          else setSaved(result.status);
        }
      } catch { onError("Браузер не смог сохранить статус."); }
      finally { setPending(false); }
    }}>
      {statuses.map((status) => <option key={status}>{status}</option>)}
    </select>
  </label>;
}

export function LabPlayer({ plan, urls, selected, safe, slots }: {
  plan: EditPlan; urls: Record<string, string>; selected: string; safe: boolean; slots: boolean;
}) {
  const ref = useRef<PlayerRef>(null);
  const [frame, setFrame] = useState(0);
  const { component } = videoComposition(plan);
  const dimensions = videoDimensions(plan);
  const active = plan.universal?.find(({ id }) => id === selected);
  const start = active ? active.from + active.overlap : 0;
  useEffect(() => {
    const player = ref.current;
    if (!player) return;
    const update = (event: { detail: { frame: number } }) => setFrame(event.detail.frame);
    player.addEventListener("frameupdate", update);
    return () => player.removeEventListener("frameupdate", update);
  }, []);
  useEffect(() => { ref.current?.seekTo(start); }, [selected, start]);
  return <>
    <div className={styles.player}>
      <Player ref={ref} component={component} compositionWidth={dimensions.width} compositionHeight={dimensions.height}
        fps={dimensions.fps} durationInFrames={dimensions.durationInFrames} inputProps={{ plan, urls, sceneGuides: { safe, slots } }}
        controls style={{ width: "100%", aspectRatio: "9 / 16" }} />
    </div>
    <div className={styles.frameControls}>
      <Button variant="outline" aria-label="Предыдущий кадр" onClick={() => ref.current?.seekTo(Math.max(0, frame - 1))}>−1</Button>
      <label className={styles.label}>Кадр {Math.min(plan.duration, frame + 1)} / {plan.duration}
        <input aria-label="Кадр таймлайна" type="range" min={0} max={plan.duration - 1} value={Math.min(plan.duration - 1, frame)}
          onChange={(event) => ref.current?.seekTo(Number(event.target.value))} />
      </label>
      <Button variant="outline" aria-label="Следующий кадр" onClick={() => ref.current?.seekTo(Math.min(plan.duration - 1, frame + 1))}>+1</Button>
    </div>
  </>;
}

export function MotionLab({ userId, approvals = {} }: { userId: string; approvals?: ApprovalMap }) {
  const [scenes, setScenes] = useState(demoScenes);
  const [selected, setSelected] = useState(demoScenes[0].id);
  const [assets, setAssets] = useState(demoAssets);
  const [urls, setUrls] = useState<Record<string, string>>(demoUrls);
  const [category, setCategory] = useState<Category>("layouts");
  const [motionSlot, setMotionSlot] = useState("main");
  const [safe, setSafe] = useState(false);
  const [slots, setSlots] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState<number>();
  const [download, setDownload] = useState<{ source: EditPlan; url: string }>();
  const [prepared, setPrepared] = useState<{ source: EditPlan; plan: EditPlan }>();
  const controller = useRef<AbortController | null>(null);
  const sources = useRef<Record<string, File>>({});
  const localUrls = useRef(new Set<string>());
  const outputUrl = useRef<string | undefined>(undefined);
  const compiled = useMemo(() => compileSceneTimeline(scenes, assets), [scenes, assets]);

  useEffect(() => {
    const files = localUrls.current;
    return () => {
      controller.current?.abort();
      for (const url of files) URL.revokeObjectURL(url);
      files.clear();
      if (outputUrl.current) URL.revokeObjectURL(outputUrl.current);
    };
  }, []);
  useEffect(() => {
    let current = true;
    void prepareSceneTypography(compiled).then((plan) => {
      if (current) setPrepared({ source: compiled, plan });
    }).catch((error: unknown) => {
      if (current) setPrepared({ source: compiled, plan: { ...compiled, issues: [...compiled.issues, { level: "error", message: messageOf(error) }] } });
    });
    return () => { current = false; };
  }, [compiled]);

  const plan = prepared?.source === compiled ? prepared.plan : undefined;
  const ready = Boolean(plan && !plan.issues.some(({ level }) => level === "error"));
  const scene = scenes.find(({ id }) => id === selected) ?? scenes[0];
  const index = scenes.indexOf(scene);
  const definitions = mediaDefinitions(scene.layoutId);
  const activeMotionSlot = Object.hasOwn(definitions, motionSlot) ? motionSlot : "main";

  function change(update: Partial<SceneSpec>) {
    setScenes((previous) => previous.map((item) => item.id === scene.id ? { ...item, ...update } : item));
  }
  function changeLayout(layoutId: LayoutId) {
    if (scene.layoutId === layoutId) return;
    const next = demoScene(layoutId, scene.id);
    for (const [slot, definition] of Object.entries(mediaDefinitions(layoutId))) {
      const previous = scene.mediaSlots[slot];
      const asset = assets.find(({ id }) => id === previous?.assetId);
      if (previous && (!definition.landscape || (asset?.dimensions && asset.dimensions.width > asset.dimensions.height))) {
        next.mediaSlots[slot] = { ...previous, fit: definition.fits.includes(previous.fit) ? previous.fit : definition.fits[0],
          scale: definition.landscape ? 1 : previous.scale };
        const preset = scene.motion[slot] ?? next.motion[slot] ?? "static";
        next.motion[slot] = next.mediaSlots[slot].fit === "contain" && motions[preset].needsCover ? "static" : preset;
      }
    }
    change({ ...next, durationInFrames: scene.durationInFrames, transition: scene.transition, themeId: scene.themeId });
  }
  function moveScene(direction: -1 | 1) {
    const next = [...scenes];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setScenes(next);
  }
  function editSlot(slot: string, changeSlot: Partial<SceneSpec["mediaSlots"][string]>) {
    change({ mediaSlots: { ...scene.mediaSlots, [slot]: { ...scene.mediaSlots[slot], ...changeSlot } } });
  }
  async function upload(slot: string, file: File) {
    setBusy(true);
    setMessage("");
    try {
      const asset = await inspectVideoAsset(file, "scenes");
      const url = URL.createObjectURL(file);
      sources.current[asset.id] = file;
      localUrls.current.add(url);
      setUrls((previous) => ({ ...previous, [asset.id]: url }));
      setAssets((previous) => [...previous, asset]);
      const maxFrames = asset.kind === "video" ? Math.floor((asset.durationMs ?? 0) * sceneFormat.fps / 1000) : scene.durationInFrames;
      change({ durationInFrames: Math.max(1, Math.min(scene.durationInFrames, maxFrames)),
        mediaSlots: { ...scene.mediaSlots, [slot]: { ...scene.mediaSlots[slot], assetId: asset.id, trimInFrames: 0 } } });
    } catch (error) { setMessage(messageOf(error)); }
    finally { setBusy(false); }
  }
  async function render() {
    if (!plan || !ready || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setProgress(0);
    setMessage("");
    try {
      const blob = await browserRenderProvider.render({ plan, files: sources.current, assets, examples: demoUrls },
        abort.signal, setProgress, setStage);
      abort.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      if (outputUrl.current) URL.revokeObjectURL(outputUrl.current);
      outputUrl.current = url;
      setDownload({ source: compiled, url });
    } catch (error) { setMessage(abort.signal.aborted ? "Экспорт отменён." : messageOf(error)); }
    finally { controller.current = null; setProgress(undefined); }
  }

  return <>
    <div className="studio-meta"><Link className="section-link" href="/studio">← К материалам</Link></div>
    <div className={styles.grid}>
      <section className="work-section" aria-label="Библиотека">
        <h2>Библиотека</h2>
        <div className={styles.categories} aria-label="Разделы библиотеки">
          {(Object.keys(categories) as Category[]).map((id) => <Button key={id} variant={id === category ? "default" : "outline"}
            aria-pressed={id === category} onClick={() => setCategory(id)}>{categories[id]}</Button>)}
        </div>
        {category === "layouts" && (Object.keys(layouts) as LayoutId[]).map((id) => (
          <div className={styles.entry} key={id}>
            <Button variant="outline" aria-pressed={scene.layoutId === id} disabled={busy} onClick={() => changeLayout(id)}>{id} · {layouts[id].title}</Button>
            <RegistryStatus userId={userId} id={`layout:${id}`} label={id} entry={layouts[id]} onError={setMessage} approvals={approvals} />
          </div>
        ))}
        {category === "motion" && <>
          <label className={styles.label}>Медиа-слот<select value={activeMotionSlot} onChange={(event) => setMotionSlot(event.target.value)}>
            {Object.entries(definitions).map(([id, definition]) => <option key={id} value={id}>{definition.label}</option>)}
          </select></label>
          {(Object.keys(motions) as MotionId[]).map((id) => <div className={styles.entry} key={id}>
            <Button variant="outline" aria-pressed={(scene.motion[activeMotionSlot] ?? "static") === id}
              disabled={busy || (motions[id].needsCover && scene.mediaSlots[activeMotionSlot].fit !== "cover")}
              onClick={() => change({ motion: { ...scene.motion, [activeMotionSlot]: id } })}>{motions[id].title}</Button>
            <RegistryStatus userId={userId} id={`motion:${id}`} label={motions[id].title} entry={motions[id]} onError={setMessage} approvals={approvals} />
          </div>)}
        </>}
        {category === "transitions" && (Object.keys(transitions) as (keyof typeof transitions)[]).map((id) => (
          <Button className={styles.entry} key={id} disabled={busy} variant="outline" aria-pressed={scene.transition.id === id}
            onClick={() => change({ transition: id === "cut" ? { id } : { id, durationInFrames: transitions[id].frames } })}>{transitions[id].title}</Button>
        ))}
        {category === "themes" && <p className={styles.theme}><span style={{ backgroundColor: themes.editorial.canvas }} />{themes.editorial.title}</p>}
      </section>
      <section className="work-section" aria-label="Предпросмотр">
        <h2>Предпросмотр</h2>
        {ready && plan ? <LabPlayer plan={plan} urls={urls} selected={scene.id} safe={safe} slots={slots} />
          : <p className={styles.placeholder} role="status">{plan ? "Проверьте параметры сцен" : "Подготовка кадров…"}</p>}
        <div className={styles.controls}>
          <label><input type="checkbox" checked={safe} onChange={(event) => setSafe(event.target.checked)} /> Безопасная зона</label>
          <label><input type="checkbox" checked={slots} onChange={(event) => setSlots(event.target.checked)} /> Границы слотов</label>
        </div>
        <div className={styles.controls}>
          <Button disabled={!ready || progress !== undefined || busy} onClick={() => void render()}>Экспортировать MP4</Button>
          {progress !== undefined && <>
            <progress aria-label="Готовность экспорта" max={1} value={progress} />
            <Button variant="outline" onClick={() => controller.current?.abort()}>Отменить</Button>
          </>}
          {download?.source === compiled && <a className={buttonVariants({ variant: "outline" })} href={download.url} download="balans-motion-lab.mp4">Скачать MP4</a>}
        </div>
        {!message && (progress !== undefined || download?.source === compiled) &&
          <p role="status" className={"rounded-status px-2 py-1 text-xs font-medium " + (progress === undefined
            ? "bg-success-surface text-success-foreground" : "bg-info-surface text-info-foreground")}>{stage}</p>}
        {message && <p className="form-error" role="status">{message}</p>}
        {plan?.issues.length ? <ul className={styles.issues}>
          {plan.issues.map(({ level, message }, i) => <li key={i} className={level === "error" ? "form-error" : "muted"}>{message}</li>)}
        </ul> : null}
      </section>
      <section className="work-section" aria-label="Параметры сцены">
        <h2>{scene.layoutId} · {layouts[scene.layoutId].title}</h2>
        <fieldset disabled={busy} className={styles.fields}>
          <label className={styles.label}>Длительность, кадров
            <input type="number" min={1} max={1800} value={scene.durationInFrames}
              onChange={(event) => change({ durationInFrames: Math.max(1, Math.min(1800, Math.trunc(Number(event.target.value)))) })} />
          </label>
          {scene.transition.id !== "cut" && <label className={styles.label}>Входящий переход, кадров
            <input type="number" min={2} max={1800} value={scene.transition.durationInFrames} onChange={(event) => {
              if (scene.transition.id !== "cut") change({ transition: { ...scene.transition, durationInFrames: Math.max(2, Math.min(1800, Math.trunc(Number(event.target.value)))) } });
            }} />
          </label>}
          {Object.entries(textDefinitions(scene.layoutId)).map(([id, definition]) => (
            <label key={id} className={styles.label}>{definition.label}<textarea rows={2} maxLength={definition.max} value={scene.textSlots[id] ?? ""}
              onChange={(event) => change({ textSlots: { ...scene.textSlots, [id]: event.target.value } })} /></label>
          ))}
          {scene.layoutId === "F02" && <CaptionInputs value={scene.layoutParams} disabled={busy}
            onChange={(layoutParams) => change({ layoutParams })} />}
          {scene.layoutId === "M01" && <div className={styles.controls}>
            {([["index", "Номер"], ["count", "Всего"]] as const).map(([id, label]) => <label key={id} className={styles.label}>{label}
              <input type="number" min={1} max={20} value={Number(scene.layoutParams[id] ?? 1)}
                onChange={(event) => change({ layoutParams: { ...scene.layoutParams, [id]: Math.max(1, Math.min(20, Math.trunc(Number(event.target.value)))) } })} />
            </label>)}
          </div>}
          {Object.entries(definitions).map(([id, definition]) => {
            const slot = scene.mediaSlots[id];
            const asset = assets.find(({ id }) => id === slot.assetId);
            return <fieldset key={id} className={styles.slot}>
              <legend>{definition.label}</legend>
              <p className="muted">{asset?.name}</p>
              <input type="file" aria-label={`Загрузить: ${definition.label}`} accept={videoAccept("scenes")}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void upload(id, file);
                }} />
              <label className={styles.label}>Кадрирование<select value={slot.fit} onChange={(event) => {
                const fit = event.target.value as "cover" | "contain";
                change({ mediaSlots: { ...scene.mediaSlots, [id]: { ...slot, fit } },
                  motion: { ...scene.motion, [id]: fit === "contain" && motions[scene.motion[id] ?? "static"].needsCover ? "static" : scene.motion[id] ?? "static" } });
              }}>
                {definition.fits.map((fit) => <option key={fit} value={fit}>{fit === "cover" ? "Заполнить" : "Вписать"}</option>)}
              </select></label>
              <label className={styles.label}>Движение<select value={scene.motion[id] ?? "static"} onChange={(event) =>
                change({ motion: { ...scene.motion, [id]: event.target.value as MotionId } })}>
                {(Object.keys(motions) as MotionId[]).map((motion) => <option key={motion} value={motion}
                  disabled={motions[motion].needsCover && slot.fit !== "cover"}>{motions[motion].title}</option>)}
              </select></label>
              {(["focusX", "focusY", "scale"] as const).map((key) => <label key={key} className={styles.label}>
                {key === "scale" ? `Масштаб · ${slot.scale}×` : `Фокус ${key.slice(-1)} · ${slot[key]}%`}
                <input type="range" min={key === "scale" ? 1 : 0} max={key === "scale" ? 3 : 100} step={key === "scale" ? 0.05 : 1}
                  disabled={key === "scale" && definition.landscape} value={slot[key]}
                  onChange={(event) => editSlot(id, { [key]: Number(event.target.value) })} />
              </label>)}
              {asset?.kind === "video" && <label className={styles.label}>Начало клипа, кадр
                <input type="number" min={0} value={slot.trimInFrames}
                  onChange={(event) => editSlot(id, { trimInFrames: Math.max(0, Math.trunc(Number(event.target.value))) })} />
              </label>}
            </fieldset>;
          })}
        </fieldset>
      </section>
    </div>
    <section className="work-section" aria-label="Последовательность сцен">
      <div className="section-heading"><h2>Таймлайн</h2><span className="muted">{(compiled.duration / compiled.fps).toFixed(2)} с</span></div>
      <div className={styles.timeline}>
        {scenes.map((item) => <Button key={item.id} variant={selected === item.id ? "default" : "outline"} disabled={busy}
          aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>{item.layoutId} · {item.durationInFrames} к.</Button>)}
      </div>
      <div className={styles.controls}>
        <Button variant="outline" disabled={busy || index === 0} onClick={() => moveScene(-1)}>Сдвинуть влево</Button>
        <Button variant="outline" disabled={busy || index === scenes.length - 1} onClick={() => moveScene(1)}>Сдвинуть вправо</Button>
      </div>
    </section>
  </>;
}
