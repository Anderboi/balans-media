import { MontageThumbnail } from "./montage-thumbnail";
import { Button } from "@/components/ui/button";
import { changeSlideOrder } from "@/lib/studio-import";
import { maxEditorialMaterials, minEditorialSceneMs, newEditorialMedia, type EditorialBranding, type EditorialMedia, type EditorialSettings, type VideoAsset } from "@/lib/video/model";

export type EditorialSlot = "intro" | "board" | `item:${string}`;

export function setEditorialMedia(settings: EditorialSettings, slot: EditorialSlot, media: Partial<EditorialMedia>): EditorialSettings {
  if (slot === "intro" || slot === "board") return { ...settings, [slot]: { ...settings[slot], ...media } };
  return { ...settings, items: settings.items.map((item) => `item:${item.id}` === slot ? { ...item, media: { ...item.media, ...media } } : item) };
}

export function editorialAssetFields(asset: VideoAsset, media: EditorialMedia): Partial<EditorialMedia> {
  return {
    assetId: asset.id, trimMs: 0, endMs: undefined,
    durationMs: asset.kind === "video"
      ? Math.max(minEditorialSceneMs, Math.min(media.durationMs, asset.durationMs ?? media.durationMs)) : media.durationMs,
  };
}

export function EditorialBrandingInputs({ branding, onChange }: {
  branding: EditorialBranding; onChange: (branding: EditorialBranding) => void;
}) {
  return <>
    <label className="montage-check">
      <input type="checkbox" checked={branding.enabled}
        onChange={(event) => onChange({ ...branding, enabled: event.target.checked })} />
      Показывать название компании
    </label>
    {branding.enabled && <>
      <label className="montage-caption-field">Название компании
        <input maxLength={50} value={branding.name}
          onChange={(event) => onChange({ ...branding, name: event.target.value })} />
      </label>
      <label className="montage-caption-field">Выравнивание
        <select value={branding.align}
          onChange={(event) => onChange({ ...branding, align: event.target.value as EditorialBranding["align"] })}>
          <option value="left">Слева</option>
          <option value="center">По центру</option>
          <option value="right">Справа</option>
        </select>
      </label>
      <label className="montage-check">
        <input type="checkbox" checked={branding.divider}
          onChange={(event) => onChange({ ...branding, divider: event.target.checked })} />
        Разделительная линия
      </label>
      {!branding.name.trim() && <p className="muted">Пока название пустое, футер и линия не отображаются.</p>}
    </>}
  </>;
}

export function SecondsField({ label, value, onChange, min = 0, max, optional = false }: {
  label: string; value?: number; onChange: (value: number | undefined) => void; min?: number; max?: number; optional?: boolean;
}) {
  return <label className="montage-caption-field">{label}
    <input type="number" min={min / 1000} max={max === undefined ? undefined : max / 1000} step="any"
      placeholder={optional ? "До конца файла" : undefined} value={value === undefined ? "" : value / 1000}
      onChange={(event) => {
        const number = event.target.valueAsNumber;
        onChange(Number.isFinite(number) ? Math.round(number * 1000) : optional ? undefined : 0);
      }} />
  </label>;
}

function MediaSettings({ title, media, assets, urls, still, muteVideo = false, pick, change }: {
  title: string; media: EditorialMedia; assets: VideoAsset[]; urls: Record<string, string> | null; still?: boolean;
  muteVideo?: boolean; pick: () => void; change: (fields: Partial<EditorialMedia>) => void;
}) {
  const asset = assets.find(({ id }) => id === media.assetId);
  const available = assets.filter(({ kind }) => kind === "image" || (!still && kind === "video"));
  return <>
    <div className="montage-source-row">
      {asset && <MontageThumbnail src={urls?.[asset.id]} kind={asset.kind} />}
      <div>
        <Button variant="outline" onClick={pick}>{asset ? "Заменить файл" : still ? "Загрузить изображение" : "Загрузить фото или видео"}</Button>
        {asset && <p className="muted">{asset.name}{!urls?.[asset.id] && " · файл недоступен"}</p>}
      </div>
    </div>
    {available.length > 0 && <label className="montage-caption-field">Файл из проекта
      <select aria-label={`${title} · файл из проекта`} value={media.assetId ?? ""} onChange={(event) => {
        const next = available.find(({ id }) => id === event.target.value);
        change(next ? editorialAssetFields(next, media) : { assetId: undefined });
      }}>
        <option value="">Выберите файл</option>
        {available.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    <SecondsField label="Длительность сцены, с" value={media.durationMs} min={minEditorialSceneMs} max={60_000}
      onChange={(value) => change({ durationMs: value ?? 0 })} />
    {asset && <details className="sample-v2-options">
      <summary>Кадрирование и движение{asset.kind === "video" ? " клипа" : ""}</summary>
      <label className="montage-caption-field">Заполнение кадра
        <select value={media.fit} onChange={(event) => change({ fit: event.target.value === "contain" ? "contain" : "cover" })}>
          <option value="cover">Заполнить</option><option value="contain">Показать целиком</option>
        </select>
      </label>
      <label className="montage-caption-field">Фокус по горизонтали · {media.focusX}%
        <input type="range" min="0" max="100" value={media.focusX} onChange={(event) => change({ focusX: event.target.valueAsNumber })} />
      </label>
      <label className="montage-caption-field">Фокус по вертикали · {media.focusY}%
        <input type="range" min="0" max="100" value={media.focusY} onChange={(event) => change({ focusY: event.target.valueAsNumber })} />
      </label>
      <label className="montage-caption-field">Масштаб · {media.scale}×
        <input type="range" min="1" max="3" step="0.05" value={media.scale} onChange={(event) => change({ scale: event.target.valueAsNumber })} />
      </label>
      <label className="montage-check"><input type="checkbox" checked={media.zoom} onChange={(event) => change({ zoom: event.target.checked })} />
        Плавное приближение на 4%
      </label>
      {asset.kind === "video" && <>
        <SecondsField label="Начало фрагмента, с" value={media.trimMs} max={asset.durationMs ?? undefined}
          onChange={(value) => change({ trimMs: value ?? 0 })} />
        <SecondsField label="Конец фрагмента, с" value={media.endMs} max={asset.durationMs ?? undefined} optional
          onChange={(value) => change({ endMs: value, ...(value && value > media.trimMs
            ? { durationMs: Math.max(minEditorialSceneMs, Math.min(60_000, value - media.trimMs)) } : {}) })} />
        {muteVideo ? <p className="muted">Звук исходного видео выключен.</p> : <>
          <label className="montage-caption-field">Громкость клипа · {Math.round(media.volume * 100)}%
            <input type="range" min="0" max="1" step="0.05" value={media.volume} onChange={(event) => change({ volume: event.target.valueAsNumber })} />
          </label>
          <Button variant="ghost" disabled={!media.volume} onClick={() => change({ volume: 0 })}>Отключить звук клипа</Button>
        </>}
      </>}
    </details>}
  </>;
}

export function EditorialInputs({ settings, assets, urls, busy, update, pick, variant = "v1" }: {
  settings: EditorialSettings; assets: VideoAsset[]; urls: Record<string, string> | null; busy: boolean;
  update: (settings: EditorialSettings) => void; pick: (slot: EditorialSlot) => void; variant?: "v1" | "v2";
}) {
  const v2 = variant === "v2";
  const mediaSettings = (slot: EditorialSlot, title: string, media: EditorialMedia) => <MediaSettings
    title={title} media={media} assets={assets} urls={urls} still={slot === "board" && !v2}
    muteVideo={slot === "board" && v2} pick={() => pick(slot)}
    change={(fields) => update(setEditorialMedia(settings, slot, fields))} />;
  return <fieldset className="idea-form montage-settings" disabled={busy}>
    <div className="montage-audio">
      <h3>Обложка</h3>
      {mediaSettings("intro", "Обложка", settings.intro)}
    </div>
    <div className="montage-audio">
      <h3>Общая композиция</h3>
      {v2 ? <p className="muted">Полноэкранная композиция без текста и графики; фото или видео, cover или contain.</p>
        : <p className="muted">Загрузите изображение материалов в интерьерном контексте.</p>}
      {!v2 && <>
        <label className="montage-caption-field">Заголовок композиции
          <input maxLength={100} value={settings.board.title} onChange={(event) => update({ ...settings, board: { ...settings.board, title: event.target.value } })} />
        </label>
        <label className="montage-caption-field">Подпись
          <textarea rows={2} maxLength={160} value={settings.board.caption} onChange={(event) => update({ ...settings, board: { ...settings.board, caption: event.target.value } })} />
        </label>
      </>}
      {mediaSettings("board", "Общая композиция", settings.board)}
    </div>
    <div className="section-heading"><h3>Материалы</h3><span>{settings.items.length}/{maxEditorialMaterials}</span></div>
    <Button variant="outline" disabled={settings.items.length >= maxEditorialMaterials}
      onClick={() => update({ ...settings, items: [...settings.items, { id: crypto.randomUUID(), name: "", description: "", media: newEditorialMedia() }] })}>
      Добавить материал
    </Button>
    <ol className="montage-scenes">
      {settings.items.map((item, index) => {
        const change = (fields: Partial<typeof item>) => update({ ...settings, items: settings.items.map((entry) => entry.id === item.id ? { ...entry, ...fields } : entry) });
        return <li key={item.id}>
          <label className="montage-caption-field">Название материала {index + 1}
            <textarea rows={2} maxLength={100} value={item.name} onChange={(event) => change({ name: event.target.value })} />
          </label>
          <label className="montage-caption-field">Описание
            <textarea rows={2} maxLength={160} value={item.description} onChange={(event) => change({ description: event.target.value })} />
          </label>
          {mediaSettings(`item:${item.id}`, `Материал ${index + 1}`, item.media)}
          <div className="studio-actions">
            <Button variant="ghost" aria-label={`Поднять материал ${index + 1}`} disabled={index === 0}
              onClick={() => update({ ...settings, items: changeSlideOrder(settings.items, index, -1) })}>↑</Button>
            <Button variant="ghost" aria-label={`Опустить материал ${index + 1}`} disabled={index === settings.items.length - 1}
              onClick={() => update({ ...settings, items: changeSlideOrder(settings.items, index, 1) })}>↓</Button>
            <Button variant="ghost" onClick={() => update({ ...settings, items: settings.items.filter(({ id }) => id !== item.id) })}>Убрать</Button>
          </div>
        </li>;
      })}
    </ol>
  </fieldset>;
}
