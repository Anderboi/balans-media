import { MontageThumbnail } from "@/components/studio/montage-thumbnail";
import { Button } from "@/components/ui/button";
import { changeSlideOrder } from "@/lib/studio-import";
import { defaultRoomFocus, materialCaption, roomZoomLimit, type MaterialsSettings, type VideoAsset } from "@/lib/video/model";

export type MaterialsSlot = "interior" | "moodboard" | "samples";

export function MaterialsInputs({ value, assets, urls, disabled, pick, update, version2, pickSound }: {
  value: MaterialsSettings; assets: VideoAsset[]; urls: Record<string, string> | null; disabled: boolean;
  pick: (slot: MaterialsSlot, replace?: string) => void; update: (value: MaterialsSettings) => void;
  version2: boolean; pickSound: (sampleId: string) => void;
}) {
  const maxZoom = roomZoomLimit(assets.find(({ id }) => id === value.interior)?.dimensions);
  return <fieldset className="idea-form montage-settings" disabled={disabled}>
    {(["interior", "moodboard"] as const).map((slot) => {
      const id = value[slot];
      const title = slot === "interior" ? "Интерьер" : "Мудборд";
      return <div className="montage-audio" key={slot}>
        {id ? <div className="montage-source-row">
          <MontageThumbnail src={urls?.[id]} kind={assets.find((asset) => asset.id === id)?.kind} />
          <div>
            <Button variant="outline" onClick={() => pick(slot)}>{title} · заменить</Button>
            {!urls?.[id] && <p className="muted">Файл недоступен</p>}
          </div>
        </div> : <Button variant="outline" onClick={() => pick(slot)}>{title} · добавить</Button>}
      </div>;
    })}
    <div className="section-heading"><h3>Образцы</h3><span>{value.samples.length}/7</span></div>
    <p className="muted">{version2 ? "Шесть образцов дают ролик на 12,6 с. Можно добавить 5–7." : "Добавьте 5–7 фото с одинаковым фоном и образцом по центру."}</p>
    <Button variant="outline" disabled={value.samples.length === 7} onClick={() => pick("samples")}>Добавить образцы</Button>
    <ol className="montage-scenes">
      {value.samples.map((sample, index) => {
        const change = (fields: Partial<typeof sample>) => update({
          ...value, samples: value.samples.map((item) => item === sample ? { ...item, ...fields } : item),
        });
        const focus = sample.roomFocus ?? defaultRoomFocus;
        const sound = assets.find(({ id }) => id === sample.sfx);
        return <li key={sample.assetId}>
        <div className="montage-source-row">
          <MontageThumbnail src={urls?.[sample.assetId]} />
          <div className="montage-caption-field">
            <label htmlFor={`material-${sample.assetId}`}>{version2 ? "Материал" : "Подпись образца"} {index + 1}</label>
            <input id={`material-${sample.assetId}`} value={materialCaption(sample, assets.find(({ id }) => id === sample.assetId)?.name)}
              placeholder="Без подписи" maxLength={80} onChange={(event) => update({
                ...value, samples: value.samples.map((item) => item === sample ? { ...item, title: event.target.value, customTitle: true } : item),
              })} />
            {!urls?.[sample.assetId] && <p className="muted">Файл недоступен</p>}
          </div>
        </div>
        {version2 && <details className="sample-v2-options">
          <summary>Применение, фокус и звук</summary>
          <label htmlFor={`sample-use-${sample.assetId}`}>Где применён</label>
          <input id={`sample-use-${sample.assetId}`} value={sample.use ?? ""} maxLength={80}
            placeholder="Например, стены" onChange={(event) => change({ use: event.target.value })} />
          <label className="montage-check">
            <input type="checkbox" checked={sample.cutout ?? false} onChange={(event) => change({ cutout: event.target.checked })} />
            Образец на прозрачном фоне
          </label>
          {value.version2?.mode !== "swatch-only" && <>
            {([["x", "Горизонталь"], ["y", "Вертикаль"], ["zoom", "Приближение"]] as const).map(([key, label]) => {
              const scale = key === "zoom" ? 1 : 100;
              const number = key === "zoom" ? Math.min(maxZoom, focus.zoom) : Math.round(focus[key] * scale);
              return <div className="montage-caption-field" key={key}>
                <label htmlFor={`room-${sample.assetId}-${key}`}>{label} · {number}{key === "zoom" ? "×" : "%"}</label>
                <input id={`room-${sample.assetId}-${key}`} type="range" min={key === "zoom" ? 1 : 0} max={key === "zoom" ? maxZoom : 100}
                  step={key === "zoom" ? 0.05 : 1} value={number}
                  onChange={(event) => change({ roomFocus: { ...focus, [key]: event.target.valueAsNumber / scale } })} />
              </div>;
            })}
          </>}
          <div className="studio-actions">
            <Button variant="outline" onClick={() => pickSound(sample.assetId)}>{sound ? "Заменить звук" : "Добавить звук"}</Button>
            {sound && <Button variant="ghost" onClick={() => change({ sfx: undefined })}>Убрать звук</Button>}
          </div>
          {sound && <p className="muted">{sound.name}</p>}
        </details>}
        <div className="studio-actions">
          <Button variant="ghost" aria-label={`Поднять материал ${index + 1}`} disabled={!index}
            onClick={() => update({ ...value, samples: changeSlideOrder(value.samples, index, -1) })}>↑</Button>
          <Button variant="ghost" aria-label={`Опустить материал ${index + 1}`} disabled={index === value.samples.length - 1}
            onClick={() => update({ ...value, samples: changeSlideOrder(value.samples, index, 1) })}>↓</Button>
          <Button variant="ghost" onClick={() => pick("samples", sample.assetId)}>Заменить</Button>
          <Button variant="ghost" onClick={() => update({ ...value, samples: value.samples.filter((item) => item !== sample) })}>Убрать</Button>
        </div>
      </li>; })}
    </ol>
  </fieldset>;
}
