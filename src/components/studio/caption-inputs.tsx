"use client";

import { layouts } from "@/lib/video/scene-registry";
import styles from "./motion-lab.module.css";

type Params = ReturnType<typeof layouts.F02.params.parse>;

export function CaptionInputs({ value, onChange, disabled = false }: {
  value: unknown; onChange: (params: Params) => void; disabled?: boolean;
}) {
  const parsed = layouts.F02.params.safeParse(value);
  const params = parsed.success ? parsed.data : layouts.F02.params.parse({});
  const update = (patch: Partial<Params>) => onChange({ ...params, ...patch });
  return <div className={styles.fields}>
    <p className="muted">F02 · оформление подписи</p>
    <label className={styles.label}>Оформление
      <select value={params.appearance} disabled={disabled}
        onChange={(event) => update({ appearance: event.target.value as Params["appearance"] })}>
        <option value="clean">Clean — поверх медиа</option>
        <option value="gradient">Soft Contrast — градиент</option>
        <option value="panel">Editorial Panel — панель</option>
      </select>
    </label>
    <label className={styles.label}>Выравнивание
      <select value={params.alignment} disabled={disabled}
        onChange={(event) => update({ alignment: event.target.value as Params["alignment"] })}>
        <option value="left">Слева</option>
        <option value="center">По центру</option>
      </select>
    </label>
    <label className={styles.label}>Цвет текста
      <select value={params.textColor} disabled={disabled || params.appearance !== "clean"}
        onChange={(event) => update({ textColor: event.target.value as Params["textColor"] })}>
        <option value="light">Светлый</option>
        <option value="dark">Тёмный</option>
      </select>
    </label>
    {params.appearance !== "clean" && <p className="muted">Цвет задаётся оформлением и доступен только для Clean.</p>}
  </div>;
}
