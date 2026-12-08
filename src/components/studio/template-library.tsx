"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { archiveVideoTemplate, createVideoFromTemplate } from "@/app/studio/template-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { sceneTimelineLength, systemStarter, type TemplateRecord } from "@/lib/video/video-template";
import { interiorTemplate } from "@/lib/video/model";
import {
  activeTemplateCount, filterTemplateItems, templateVisibilityFilterLabels, templateVisibilityFilters,
  type TemplateVisibilityFilter,
} from "@/lib/video/template-visibility";
import { motionTemplates } from "@/video/registry";
import { useTemplateVisibility } from "./use-template-visibility";
import styles from "./template-library.module.css";

export function TemplateLibrary({ templates, userId, workspaceId }: {
  templates: TemplateRecord[]; userId: string; workspaceId?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<TemplateVisibilityFilter>("all");
  const { hidden, toggle } = useTemplateVisibility(userId, workspaceId);
  const system = Object.entries(motionTemplates);
  const activeCount = activeTemplateCount([
    ...system.map(([id]) => ({ id })),
    ...templates.map(({ id, archived }) => ({ id, archived })),
  ], hidden);
  const visibleSystem = new Set(filterTemplateItems(system.map(([id]) => ({ id })), hidden, filter).map(({ id }) => id));
  const visibleTemplates = filterTemplateItems(templates, hidden, filter);
  const activeLabel = activeCount % 10 === 1 && activeCount % 100 !== 11 ? "активный" : "активных";

  async function run(template: TemplateRecord, action: "video" | "archive") {
    if (action === "archive" && !window.confirm(`Архивировать «${template.title}»?`)) return;
    setBusy(true);
    setError("");
    try {
      const result = action === "video"
        ? await createVideoFromTemplate(userId, { id: template.id, version: template.version, itemId: crypto.randomUUID() })
        : await archiveVideoTemplate(userId, { id: template.id, version: template.version });
      if ("error" in result) setError(result.error ?? "Не удалось выполнить операцию.");
      else if (action === "video") router.push(`/studio/${result.id}/montage`);
      else router.refresh();
    } catch { setError("Не удалось выполнить операцию. Повторите попытку."); }
    finally { setBusy(false); }
  }

  const card = (input: {
    id: string; title: string; cover: string; duration: string; count: string; actions: React.ReactNode;
    label?: string; visible?: boolean; onToggle?: () => void;
  }) => <article key={input.id} className={styles.card}>
    {/* The bundled covers are small and already optimized. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={input.cover} alt="" width="420" height="280" />
    <h3>{input.title}</h3>
    <p className="muted">{[input.count, input.duration, input.label, input.visible === false ? "Скрыт из выбора" : null]
      .filter(Boolean).join(" · ")}</p>
    <div className={styles.actions}>
      {input.actions}
      {input.onToggle && <Button variant="ghost" aria-pressed={input.visible === false} onClick={input.onToggle}>
        {input.visible === false ? "Показать" : "Скрыть"}
      </Button>}
    </div>
  </article>;

  return <>
    <div className="section-heading"><h2>Видимость шаблонов</h2>
      <span className="muted">{activeCount} {activeLabel}</span></div>
    <p className="muted">Скрытые шаблоны остаются в библиотеке, но не предлагаются при создании нового ролика.</p>
    <div className="studio-actions" role="group" aria-label="Фильтр шаблонов">
      {templateVisibilityFilters.map((value) => <Button key={value} variant={filter === value ? "default" : "outline"}
        aria-pressed={filter === value} onClick={() => setFilter(value)}>
        {templateVisibilityFilterLabels[value]}
      </Button>)}
    </div>
    {activeCount === 0 && <p className="studio-empty">Все шаблоны скрыты. Включите хотя бы один, чтобы создавать ролики.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}

    <div className="section-heading"><h2>Мои шаблоны</h2>
      <Link href="/studio/templates?edit=new" className={buttonVariants()}>Новый шаблон</Link></div>
    {!templates.length && <p className="studio-empty">Здесь будут ваши шаблоны.</p>}
    {Boolean(templates.length) && !visibleTemplates.length && <p className="studio-empty">
      {filter === "hidden" ? "Скрытых пользовательских шаблонов нет." : "Нет активных пользовательских шаблонов."}
    </p>}
    <div className={styles.cards}>{visibleTemplates.map((template) => {
      const scenes = template.definition.scenes.map(({ scene }) => scene);
      const visible = template.archived || !hidden.has(template.id);
      return card({
        id: template.id, title: template.title, cover: "/motion-materials-composition.png",
        duration: `≈ ${(sceneTimelineLength(scenes) / 30).toFixed(1)} с`, count: `${scenes.length} сцен`,
        label: template.archived ? "В архиве" : `v${template.version}`, visible,
        onToggle: template.archived ? undefined : () => toggle(template.id),
        actions: <>
          {!template.archived && <>
            <Button disabled={busy || !visible} title={visible ? undefined : "Шаблон скрыт"}
              onClick={() => void run(template, "video")}>Создать ролик</Button>
            <Link href={`/studio/templates?edit=${template.id}`} className={buttonVariants({ variant: "outline" })}>Редактировать</Link>
            <Button variant="ghost" disabled={busy} onClick={() => void run(template, "archive")}>В архив</Button>
          </>}
          <Link href={`/studio/templates?copy=${template.id}`} className={buttonVariants({ variant: "ghost" })}>Дублировать</Link>
        </>,
      });
    })}</div>

    <section className="work-section"><h2>Системные шаблоны</h2>
      {!visibleSystem.size && <p className="studio-empty">
        {filter === "hidden" ? "Скрытых системных шаблонов нет." : "Нет активных системных шаблонов."}
      </p>}
      <div className={styles.cards}>{system.filter(([id]) => visibleSystem.has(id)).map(([id, template]) => card({
        id, title: template.title, cover: template.cover,
        duration: id === "clay-story" || id === "material-editorial" || id === "material-editorial-v2" || id === interiorTemplate
          ? "Длительность настраивается" : id === "materials-composition-2" ? "≈ 12,6 с" : "≈ 11–14 с",
        count: id === "clay-story" || id === "material-editorial" || id === "material-editorial-v2" || id === interiorTemplate
          ? "Количество сцен зависит от проекта" : `${systemStarter(id).length} сцен в заготовке`,
        visible: !hidden.has(id), onToggle: () => toggle(id),
        actions: id === interiorTemplate
          ? <span className="muted">Выбирается при монтаже видео</span>
          : <Link href={`/studio/templates?copy=${id}`} className={buttonVariants({ variant: "outline" })}>Создать заготовку</Link>,
      }))}</div>
    </section>
  </>;
}
