import { MontageThumbnail } from "@/components/studio/montage-thumbnail";
import { Button } from "@/components/ui/button";
import { changeSlideOrder } from "@/lib/studio-import";
import { materialCaption, type MaterialsSettings, type VideoAsset } from "@/lib/video/model";

export type MaterialsSlot = "interior" | "moodboard" | "samples";

export function MaterialsInputs({ value, assets, urls, disabled, pick, update }: {
  value: MaterialsSettings; assets: VideoAsset[]; urls: Record<string, string> | null; disabled: boolean;
  pick: (slot: MaterialsSlot, replace?: string) => void; update: (value: MaterialsSettings) => void;
}) {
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
    <p className="muted">Добавьте 5–7 фото с одинаковым фоном и образцом по центру.</p>
    <Button variant="outline" disabled={value.samples.length === 7} onClick={() => pick("samples")}>Добавить образцы</Button>
    <ol className="montage-scenes">
      {value.samples.map((sample, index) => <li key={sample.assetId}>
        <div className="montage-source-row">
          <MontageThumbnail src={urls?.[sample.assetId]} />
          <div className="montage-caption-field">
            <label htmlFor={`material-${sample.assetId}`}>Подпись образца {index + 1}</label>
            <input id={`material-${sample.assetId}`} value={materialCaption(sample, assets.find(({ id }) => id === sample.assetId)?.name)}
              placeholder="Без подписи" maxLength={80} onChange={(event) => update({
                ...value, samples: value.samples.map((item) => item === sample ? { ...item, title: event.target.value, customTitle: true } : item),
              })} />
            {!urls?.[sample.assetId] && <p className="muted">Файл недоступен</p>}
          </div>
        </div>
        <div className="studio-actions">
          <Button variant="ghost" aria-label={`Поднять материал ${index + 1}`} disabled={!index}
            onClick={() => update({ ...value, samples: changeSlideOrder(value.samples, index, -1) })}>↑</Button>
          <Button variant="ghost" aria-label={`Опустить материал ${index + 1}`} disabled={index === value.samples.length - 1}
            onClick={() => update({ ...value, samples: changeSlideOrder(value.samples, index, 1) })}>↓</Button>
          <Button variant="ghost" onClick={() => pick("samples", sample.assetId)}>Заменить</Button>
          <Button variant="ghost" onClick={() => update({ ...value, samples: value.samples.filter((item) => item !== sample) })}>Убрать</Button>
        </div>
      </li>)}
    </ol>
  </fieldset>;
}
