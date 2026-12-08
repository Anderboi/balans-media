"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { EditorialBrandingInputs, SecondsField } from "@/components/studio/editorial-inputs";
import { MontageThumbnail } from "@/components/studio/montage-thumbnail";
import { changeSlideOrder } from "@/lib/studio-import";
import { motionDesign } from "@/lib/video/motion-design";
import { planInteriorRhythm } from "@/lib/video/interior-rhythm";
import { applyInteriorRhythmPreset, formatPresetDuration, interiorPresetDurationMs, interiorRhythmPresetIds, interiorRhythmPresets, type InteriorRhythmPresetId } from "@/lib/video/interior-rhythm-presets";
import {
  defaultInteriorRhythm, disabledEditorialBranding, editorialBeatCounts, interiorCoverAppearances, interiorCoverDefaults,
  interiorCoverStyles, interiorMotionIntensities, interiorMotions, interiorSceneKinds, minInteriorCoverMs,
  interiorSceneLabels, maxInteriorSceneMs, maxInteriorScenes, minInteriorSceneMs,
  newInteriorMedia, newInteriorScene, type InteriorMedia, type InteriorMotion, type InteriorMotionIntensity, type InteriorRhythm,
  type InteriorCoverAppearance, type InteriorCoverStyle, type InteriorCoverTheme, type InteriorScene, type InteriorSceneKind,
  type InteriorSettings, type VideoAsset, type VideoProject,
} from "@/lib/video/model";

export type InteriorSlot = "cover" | "outro" | "music" | `scene:${string}` | `second:${string}`;
type Music = VideoProject["music"];

const motionIntensityLabels: Record<InteriorMotionIntensity, string> = {
  soft: "Мягкое", medium: "Среднее", strong: "Выразительное",
};

const motionLabels: Record<InteriorMotion, string> = {
  still: "Без движения", "zoom-in": "Медленное приближение", "zoom-out": "Медленное отдаление",
  "pan-x": "Панорама по горизонтали", "pan-y": "Панорама по вертикали",
};

function assetFor(media: InteriorMedia | undefined, assets: VideoAsset[]) {
  return media?.assetId ? assets.find(({ id }) => id === media.assetId) : undefined;
}

function SourcePicker({ label, media, assets, urls, busy, onPick }: {
  label: string; media?: InteriorMedia; assets: VideoAsset[]; urls: Record<string, string> | null;
  busy: boolean; onPick: () => void;
}) {
  const asset = assetFor(media, assets);
  return <div className="montage-source-row">
    {asset && <MontageThumbnail src={urls?.[asset.id]} kind={asset.kind} />}
    <div>
      <Button variant="outline" disabled={busy} aria-label={`${label}: ${asset ? "заменить файл" : "выбрать файл"}`} onClick={onPick}>
        {asset ? "Заменить файл" : "Выбрать файл"}
      </Button>
      {asset ? <p className="muted">{asset.name}{!urls?.[asset.id] && " · файл недоступен"}</p>
        : <p className="muted">Фото или видео</p>}
    </div>
  </div>;
}

function MediaControls({ media, asset, showDuration = true, minDurationMs = minInteriorSceneMs,
  showMotionIntensity = true, onChange }: {
  media: InteriorMedia; asset?: VideoAsset; showDuration?: boolean; minDurationMs?: number;
  showMotionIntensity?: boolean; onChange: (fields: Partial<InteriorMedia>) => void;
}) {
  const video = asset?.kind === "video";
  return <>
    {showDuration && <SecondsField label="Длительность сцены, с" value={media.durationMs}
      min={minDurationMs} max={maxInteriorSceneMs} onChange={(value) => onChange({ durationMs: value ?? minDurationMs })} />}
    <details className="sample-v2-options">
      <summary>Кадрирование и движение</summary>
      <label className="montage-caption-field">Заполнение кадра
        <select value={media.fit} onChange={(event) => onChange({ fit: event.target.value === "contain" ? "contain" : "cover" })}>
          <option value="cover">Заполнить</option><option value="contain">Показать целиком</option>
        </select>
      </label>
      <label className="montage-caption-field">Фокус по горизонтали · {media.focusX}%
        <input type="range" min="0" max="100" value={media.focusX} onChange={(event) => onChange({ focusX: event.target.valueAsNumber })} />
      </label>
      <label className="montage-caption-field">Фокус по вертикали · {media.focusY}%
        <input type="range" min="0" max="100" value={media.focusY} onChange={(event) => onChange({ focusY: event.target.valueAsNumber })} />
      </label>
      <label className="montage-caption-field">Масштаб · {media.scale.toFixed(2)}×
        <input type="range" min="1" max="3" step="0.05" value={media.scale} onChange={(event) => onChange({ scale: event.target.valueAsNumber })} />
      </label>
      <label className="montage-caption-field">Движение
        <select value={media.motion} onChange={(event) => onChange({ motion: event.target.value as InteriorMotion,
          ...(showMotionIntensity ? { motionIntensity: media.motionIntensity ?? "soft" } : {}) })}>
          {interiorMotions.map((id) => <option key={id} value={id}>{motionLabels[id]}</option>)}
        </select>
      </label>
      {showMotionIntensity && media.motion !== "still" && <label className="montage-caption-field">Интенсивность движения
        <select value={media.motionIntensity ?? "soft"}
          onChange={(event) => onChange({ motionIntensity: event.target.value as InteriorMotionIntensity })}>
          {interiorMotionIntensities.map((id) => <option key={id} value={id}>{motionIntensityLabels[id]}</option>)}
        </select>
      </label>}
      {video && <>
        <SecondsField label="Начало фрагмента, с" value={media.trimMs} max={asset.durationMs ?? undefined}
          onChange={(value) => onChange({ trimMs: value ?? 0 })} />
        <SecondsField label="Конец фрагмента, с" value={media.endMs} max={asset.durationMs ?? undefined} optional
          onChange={(value) => onChange({ endMs: value })} />
        <label className="montage-caption-field">Громкость клипа · {Math.round(media.volume * 100)}%
          <input type="range" min="0" max="1" step="0.05" value={media.volume}
            onChange={(event) => onChange({ volume: event.target.valueAsNumber })} />
        </label>
      </>}
    </details>
  </>;
}

function SceneRow({ scene, index, total, assets, urls, busy, onChange, onPick, onMove, onDuplicate, onRemove }: {
  scene: InteriorScene; index: number; total: number; assets: VideoAsset[]; urls: Record<string, string> | null;
  busy: boolean; onChange: (fields: Partial<InteriorScene>) => void; onPick: (second: boolean) => void;
  onMove: (delta: 1 | -1) => void; onDuplicate: () => void; onRemove: () => void;
}) {
  const asset = assetFor(scene.media, assets);
  const second = assetFor(scene.second, assets);
  const changeMedia = (fields: Partial<InteriorMedia>) => onChange({ media: { ...scene.media, ...fields } });
  const changeSecond = (fields: Partial<InteriorMedia>) => onChange({ second: { ...(scene.second ?? newInteriorMedia("space")), ...fields } });
  return <li>
    <div className="montage-source-row">
      <MontageThumbnail src={urls?.[asset?.id ?? ""]} kind={asset?.kind} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <label className="montage-caption-field">Тип сцены
          <select value={scene.kind} onChange={(event) => {
            const kind = event.target.value as InteriorSceneKind;
            const defaults = newInteriorMedia(kind);
            onChange({
              kind,
              media: { ...scene.media, durationMs: defaults.durationMs, motion: defaults.motion },
              second: kind === "perspective" ? scene.second ?? newInteriorMedia("space") : undefined,
            });
          }}>
            {interiorSceneKinds.map((kind) => <option key={kind} value={kind}>{interiorSceneLabels[kind]}</option>)}
          </select>
        </label>
        <p className="muted">{(scene.media.durationMs / 1000).toFixed(1).replace(".", ",")} с · {motionLabels[scene.media.motion]}</p>
      </div>
    </div>
    <div className="studio-actions">
      <Button variant="ghost" aria-label="Выше" disabled={busy || index === 0} onClick={() => onMove(-1)}>↑</Button>
      <Button variant="ghost" aria-label="Ниже" disabled={busy || index === total - 1} onClick={() => onMove(1)}>↓</Button>
      <Button variant="ghost" disabled={busy} onClick={onDuplicate}>Дублировать</Button>
      <Button variant="ghost" disabled={busy} onClick={onRemove}>Убрать</Button>
    </div>
    <details className="sample-v2-options">
      <summary>Настройки кадра</summary>
      <SourcePicker label="Исходник" media={scene.media} assets={assets} urls={urls} busy={busy} onPick={() => onPick(false)} />
      <MediaControls media={scene.media} asset={asset} onChange={changeMedia} />
      {scene.kind === "perspective" && <>
        <div className="section-heading"><h4>Второе изображение</h4></div>
        <SourcePicker label="Второй исходник" media={scene.second} assets={assets} urls={urls} busy={busy} onPick={() => onPick(true)} />
        {scene.second
          ? <MediaControls media={scene.second} asset={second} showDuration={false} onChange={changeSecond} />
          : <p className="muted">Добавьте второй кадр — без него перспектива не соберётся.</p>}
      </>}
      <label className="montage-caption-field">Подпись кадра (необязательно)
        <input maxLength={120} value={scene.caption} onChange={(event) => onChange({ caption: event.target.value })} />
      </label>
    </details>
  </li>;
}

export function InteriorInputs({ settings, assets, urls, busy, music, musicAsset, update, pick, pickMany, updateMusic }: {
  settings: InteriorSettings; assets: VideoAsset[]; urls: Record<string, string> | null; busy: boolean;
  music: Music; musicAsset?: VideoAsset; update: (settings: InteriorSettings) => void;
  pick: (slot: InteriorSlot) => void; pickMany: () => void; updateMusic: (music: Music) => void;
}) {
  const rhythm = settings.music.rhythm ?? defaultInteriorRhythm;
  const rhythmPlan = useMemo(() => planInteriorRhythm(settings, 30).plan, [settings]);
  const coverAsset = assetFor(settings.cover.media, assets);
  const coverStyle = settings.cover.style;
  const outroAsset = assetFor(settings.outro.media, assets);
  const musicAvailable = musicAsset?.durationMs === null || musicAsset?.durationMs === undefined
    ? undefined : Math.max(0, musicAsset.durationMs - settings.music.startMs);
  const bpmOut = rhythm ? rhythm.bpm < 50 || rhythm.bpm > 180 : false;
  const firstBeatOut = Boolean(rhythm?.enabled && musicAsset?.durationMs && rhythm.firstBeatMs >= musicAsset.durationMs);
  const musicShort = Boolean(rhythm?.enabled && musicAvailable !== undefined && rhythmPlan.totalMs > musicAvailable);
  const presetDurations = new Map(interiorRhythmPresetIds.map((id) => [id, interiorPresetDurationMs(settings, id)]));

  function changeScene(id: string, changes: Partial<InteriorScene>) {
    update({ ...settings, scenes: settings.scenes.map((scene) => scene.id === id ? { ...scene, ...changes } : scene) });
  }
  function changeRhythm(changes: Partial<InteriorRhythm>) {
    update({ ...settings, music: { ...settings.music, rhythm: { ...rhythm, ...changes } } });
  }
  function changeBeats(field: keyof NonNullable<InteriorRhythm["beats"]>, value: number) {
    changeRhythm({ beats: { ...rhythm.beats, [field]: value as InteriorRhythm["beats"][keyof InteriorRhythm["beats"]] } });
  }
  function addScene(kind: InteriorSceneKind) {
    update({ ...settings, scenes: [...settings.scenes, newInteriorScene(kind)] });
  }
  function duplicateScene(index: number) {
    const source = settings.scenes[index];
    const copy: InteriorScene = { ...source, id: crypto.randomUUID(),
      media: { ...source.media }, second: source.second ? { ...source.second } : undefined };
    update({ ...settings, scenes: [...settings.scenes.slice(0, index + 1), copy, ...settings.scenes.slice(index + 1)] });
  }
  function setSyncOffset(value: number) {
    const clamped = Math.max(-250, Math.min(250, Math.round(value / 10) * 10));
    changeRhythm({ syncOffsetMs: clamped });
  }

  return <fieldset className="idea-form montage-settings" disabled={busy}>
    <div className="montage-audio">
      <div className="section-heading"><h3>Обложка</h3>
        <label className="montage-check"><input type="checkbox" checked={settings.cover.enabled}
          onChange={(event) => update({ ...settings, cover: { ...settings.cover, enabled: event.target.checked } })} />
          Показывать обложку</label>
      </div>
      {settings.cover.enabled && <>
        <SourcePicker label="Обложка" media={settings.cover.media} assets={assets} urls={urls} busy={busy}
          onPick={() => pick("cover")} />
        <label className="montage-caption-field">Стиль обложки
          <select value={coverStyle} onChange={(event) => {
            const style = event.target.value as InteriorCoverStyle;
            const textAppearance = style === "minimal" ? "instant" : style === "editorial" ? "fade" : settings.cover.textAppearance;
            update({ ...settings, cover: { ...settings.cover, style, textAppearance } });
          }}>
            {interiorCoverStyles.map((style) => <option key={style} value={style}>
              {style === "editorial" ? "Editorial" : style === "minimal" ? "Minimal" : "Pure"}
            </option>)}
          </select>
        </label>
        {coverStyle !== "pure" ? <>
          <label className="montage-caption-field">Тема обложки
            <select value={settings.cover.theme}
              onChange={(event) => update({ ...settings, cover: { ...settings.cover, theme: event.target.value as InteriorCoverTheme } })}>
              <option value="light">Светлая</option><option value="dark">Тёмная</option>
            </select>
          </label>
          <label className="montage-caption-field">Появление текста
            <select value={settings.cover.textAppearance}
              onChange={(event) => update({ ...settings, cover: { ...settings.cover,
                textAppearance: event.target.value as InteriorCoverAppearance } })}>
              {interiorCoverAppearances.map((appearance) => <option key={appearance} value={appearance}>
                {appearance === "instant" ? "Мгновенно" : "Плавно"}
              </option>)}
            </select>
          </label>
          <details className="sample-v2-options">
            <summary>Текст обложки</summary>
            <label className="montage-caption-field">Заголовок
              <textarea rows={2} maxLength={100} value={settings.cover.title} placeholder="Можно оставить пустым"
                onChange={(event) => update({ ...settings, cover: { ...settings.cover, title: event.target.value } })} />
            </label>
            <label className="montage-caption-field">Название проекта
              <input maxLength={80} value={settings.cover.projectName} placeholder="Сидней Сити"
                onChange={(event) => update({ ...settings, cover: { ...settings.cover, projectName: event.target.value } })} />
            </label>
            <label className="montage-caption-field">Тип объекта
              <input maxLength={40} value={settings.cover.objectType} placeholder="Частный интерьер"
                onChange={(event) => update({ ...settings, cover: { ...settings.cover, objectType: event.target.value } })} />
            </label>
            <label className="montage-check"><input type="checkbox" checked={settings.cover.showObjectType}
              onChange={(event) => update({ ...settings, cover: { ...settings.cover, showObjectType: event.target.checked } })} />
              Показывать тип объекта
            </label>
            <label className="montage-caption-field">Город
              <input maxLength={60} value={settings.cover.city} placeholder="Москва"
                onChange={(event) => update({ ...settings, cover: { ...settings.cover, city: event.target.value } })} />
            </label>
            <label className="montage-caption-field">Площадь, м²
              <input type="number" min="0" max="100000" step="0.01" value={settings.cover.areaM2 ?? ""} placeholder="87"
                onChange={(event) => update({ ...settings, cover: { ...settings.cover,
                  areaM2: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null } })} />
            </label>
            <label className="montage-check"><input type="checkbox" checked={settings.cover.divider}
              onChange={(event) => update({ ...settings, cover: { ...settings.cover, divider: event.target.checked } })} />
              Разделительная линия
            </label>
            {Boolean(settings.cover.eyebrow || settings.cover.area || settings.cover.location || settings.cover.project) && (
              <p className="muted">Старые метаданные сохранены и используются, пока новые поля пусты.</p>
            )}
            <p className="muted">Все поля необязательны. Пустая обложка без текста — чистый кадр.</p>
          </details>
          <label className="montage-caption-field">
            {coverStyle === "minimal" ? "Интенсивность затенения" : "Интенсивность вуали"} · {settings.cover.veilIntensity}%
            <input type="range" min={motionDesign.interiorCover.intensity.min} max={motionDesign.interiorCover.intensity.max}
              step={motionDesign.interiorCover.intensity.step} value={settings.cover.veilIntensity}
              onChange={(event) => update({ ...settings, cover: { ...settings.cover, veilIntensity: event.target.valueAsNumber } })} />
          </label>
          <Button variant="ghost" disabled={settings.cover.veilIntensity === interiorCoverDefaults.veilIntensity}
            onClick={() => update({ ...settings, cover: { ...settings.cover, veilIntensity: interiorCoverDefaults.veilIntensity } })}>
            Сбросить интенсивность
          </Button>
          {coverStyle === "minimal" && (settings.cover.title.length > 60
            || [settings.cover.objectType, settings.cover.city, settings.cover.projectName].join(" ").length > 60) && (
            <p className="muted">Длинный текст: проверьте перенос, границы Y 300–800 и достаточную длительность.</p>
          )}
          {coverStyle === "minimal" && settings.cover.projectName.trim()
            && settings.cover.projectName.trim().toLocaleLowerCase("ru-RU") === settings.cover.title.trim().toLocaleLowerCase("ru-RU") && (
            <p className="muted">Название проекта совпадает с заголовком и не дублируется.</p>
          )}
        </> : <p className="muted">Pure: только фото или видео. Текст, тема и затенение сохранены и вернутся при смене стиля.</p>}
        <MediaControls media={settings.cover.media} asset={coverAsset} minDurationMs={minInteriorCoverMs}
          onChange={(fields) => update({ ...settings, cover: { ...settings.cover, media: { ...settings.cover.media, ...fields } } })} />
      </>}
    </div>

    <div className="section-heading"><h3>Кадры</h3><span>{settings.scenes.length}/{maxInteriorScenes}</span></div>
    <p className="muted">Фото и видео идут в том порядке, в котором вы их добавляете. Тип кадра можно изменить в любой момент.</p>
    <Button variant="outline" disabled={busy || settings.scenes.length >= maxInteriorScenes} onClick={pickMany}>Загрузить несколько кадров</Button>
    {!settings.scenes.length && <p className="studio-empty">Добавьте кадры или загрузите несколько фотографий сразу.</p>}
    <ol className="montage-scenes">
      {settings.scenes.map((scene, index) => <SceneRow key={scene.id} scene={scene} index={index} total={settings.scenes.length}
        assets={assets} urls={urls} busy={busy}
        onChange={(fields) => changeScene(scene.id, fields)}
        onPick={(second) => pick(`${second ? "second" : "scene"}:${scene.id}`)}
        onMove={(delta) => update({ ...settings, scenes: changeSlideOrder(settings.scenes, index, delta) })}
        onDuplicate={() => duplicateScene(index)}
        onRemove={() => update({ ...settings, scenes: settings.scenes.filter(({ id }) => id !== scene.id) })} />)}
    </ol>
    <div className="studio-actions">
      {interiorSceneKinds.map((kind) => <Button key={kind} variant="outline" disabled={settings.scenes.length >= maxInteriorScenes}
        onClick={() => addScene(kind)}>+ {interiorSceneLabels[kind]}</Button>)}
    </div>

    <div className="montage-audio">
      <div className="section-heading"><h3>Ритм монтажа</h3></div>
    <p className="muted">Пресет один раз задаёт длительности и количество ударов. Порядок, исходники, движение, фокус, масштаб и оформление обложки сохраняются.</p>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
      {interiorRhythmPresetIds.map((id: InteriorRhythmPresetId) => {
        const preset = interiorRhythmPresets[id];
        return <div key={id} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 12,
          display: "flex", flexDirection: "column", gap: 8 }}>
          <strong>{preset.label}</strong>
          <p className="muted" style={{ margin: 0 }}>{preset.description}</p>
          <p className="muted" style={{ margin: 0 }}>Ожидаемая длительность: {formatPresetDuration(presetDurations.get(id) ?? 0)}</p>
          <Button variant="outline" disabled={busy} onClick={() => {
            if (!window.confirm(`Применить «${preset.label}»? Текущие длительности и количество ударов будут заменены.`)) return;
            update(applyInteriorRhythmPreset(settings, id));
          }}>Применить</Button>
        </div>;
      })}
    </div>

    <div className="section-heading"><h3>Музыка и ритм</h3></div>
      <Button variant="outline" disabled={busy} onClick={() => pick("music")}>{music ? "Заменить музыку" : "Добавить музыку"}</Button>
      {music
        ? <p className="muted">{musicAsset?.name ?? "файл недоступен"} · {musicAsset?.durationMs ? `${(musicAsset.durationMs / 1000).toFixed(1).replace(".", ",")} с` : "длительность неизвестна"}</p>
        : <p className="muted">Без музыки ролик собирается по длительностям сцен.</p>}
      {music && <>
        <label className="montage-caption-field">Громкость · {Math.round(music.gain * 100)}%
          <input type="range" min="0" max="1" step="0.05" value={music.gain}
            onChange={(event) => updateMusic({ ...music, gain: event.target.valueAsNumber })} />
        </label>
        <Button variant="ghost" onClick={() => updateMusic(null)}>Убрать музыку</Button>
      </>}
      <SecondsField label="Начало музыки, с" value={settings.music.startMs} max={musicAsset?.durationMs ?? undefined}
        onChange={(value) => update({ ...settings, music: { ...settings.music, startMs: value ?? 0 } })} />
      <SecondsField label="Нарастание, с" value={settings.music.fadeInMs}
        onChange={(value) => update({ ...settings, music: { ...settings.music, fadeInMs: value ?? 0 } })} />
      <SecondsField label="Затухание, с" value={settings.music.fadeOutMs}
        onChange={(value) => update({ ...settings, music: { ...settings.music, fadeOutMs: value ?? 0 } })} />
      {rhythm && <>
        <label className="montage-check"><input type="checkbox" checked={rhythm.enabled}
          onChange={(event) => changeRhythm({ enabled: event.target.checked })} />
          Синхронизировать кадры с музыкой</label>
        <p className="muted">При включённой синхронизации кадры меняются прямой склейкой по ударам. Смещение уточняет границу.</p>
        <label className="montage-caption-field">Темп, BPM
          <input type="number" min="50" max="180" step="0.1" value={rhythm.bpm}
            onChange={(event) => {
              const value = event.target.valueAsNumber;
              if (Number.isFinite(value)) changeRhythm({ bpm: Math.round(value * 10) / 10 });
            }} />
        </label>
        {bpmOut && <p className="form-error">BPM должен быть от 50 до 180.</p>}
        {rhythmPlan && <p className="muted">Один удар — {rhythmPlan.beatDurationMs.toFixed(1).replace(".", ",")} мс.</p>}
        <SecondsField label="Первая доля в файле, с" value={rhythm.firstBeatMs} min={0}
          max={musicAsset?.durationMs ?? undefined} onChange={(value) => changeRhythm({ firstBeatMs: value ?? 0 })} />
        <label className="montage-caption-field">Смещение склейки · {rhythm.syncOffsetMs === 0 ? "0 мс" : `${rhythm.syncOffsetMs > 0 ? "+" : "−"}${Math.abs(rhythm.syncOffsetMs)} мс`}
          <input type="range" min="-250" max="250" step="10" value={rhythm.syncOffsetMs}
            onChange={(event) => setSyncOffset(event.target.valueAsNumber)} />
        </label>
        <div className="studio-actions">
          <Button variant="ghost" onClick={() => setSyncOffset(rhythm.syncOffsetMs - 10)}>−10 мс</Button>
          <Button variant="ghost" onClick={() => setSyncOffset(rhythm.syncOffsetMs + 10)}>+10 мс</Button>
          <Button variant="ghost" onClick={() => setSyncOffset(0)}>Сбросить</Button>
        </div>
        <details className="sample-v2-options">
          <summary>Удары по типам сцен</summary>
          {(["cover", "space", "detail", "perspective", "atmosphere", "outro"] as const).map((field) => (
            <label key={field} className="montage-caption-field">
              {field === "cover" ? "Обложка" : field === "outro" ? "Финал" : interiorSceneLabels[field as InteriorSceneKind]}
              <select value={rhythm.beats[field]} disabled={bpmOut}
                onChange={(event) => changeBeats(field, Number(event.target.value))}>
                {editorialBeatCounts.map((beats) => <option key={beats} value={beats}>{beats} уд.</option>)}
              </select>
            </label>))}
        </details>
        {rhythm.enabled && !music && <p className="form-error">Музыка не выбрана — синхронизация не применяется.</p>}
        {firstBeatOut && <p className="form-error">Первая доля выходит за пределы музыкального файла.</p>}
        {musicShort && musicAvailable !== undefined && <p className="muted">Музыка короче ролика на {((rhythmPlan.totalMs - musicAvailable) / 1000).toFixed(2).replace(".", ",")} с; склейки останутся по сетке.</p>}
        {rhythm.enabled && rhythmPlan && <p><strong>Итого: {(rhythmPlan.totalMs / 1000).toFixed(2).replace(".", ",")} с · {rhythmPlan.totalFrames} кадров</strong></p>}
      </>}
    </div>

    <div className="montage-audio">
      <div className="section-heading"><h3>Финальная сцена</h3>
        <label className="montage-check"><input type="checkbox" checked={settings.outro.enabled}
          onChange={(event) => update({ ...settings, outro: { ...settings.outro, enabled: event.target.checked } })} />
          Показывать финал</label>
      </div>
      {settings.outro.enabled && <>
        <SourcePicker label="Финал" media={settings.outro.media} assets={assets} urls={urls} busy={busy}
          onPick={() => pick("outro")} />
        <p className="muted">Если файл не выбран, используется изображение обложки.</p>
        <label className="montage-caption-field">Фраза
          <input maxLength={100} value={settings.outro.phrase} placeholder="Тишина как материал"
            onChange={(event) => update({ ...settings, outro: { ...settings.outro, phrase: event.target.value } })} />
        </label>
        <EditorialBrandingInputs branding={settings.outro.branding ?? disabledEditorialBranding}
          onChange={(branding) => update({ ...settings, outro: { ...settings.outro, branding } })} />
        {settings.outro.media && <MediaControls media={settings.outro.media} asset={outroAsset} showMotionIntensity={false}
          onChange={(fields) => update({ ...settings, outro: { ...settings.outro, media: { ...settings.outro.media!, ...fields } } })} />}
        {!settings.outro.phrase.trim() && !settings.outro.branding?.name.trim() && <p className="muted">Без фразы и брендинга финал не будет показан.</p>}
      </>}
    </div>
  </fieldset>;
}
