"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { archiveVideoTemplate, createVideoFromTemplate } from "@/app/studio/template-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { sceneTimelineLength, systemStarter, type TemplateRecord } from "@/lib/video/video-template";
import { interiorTemplate } from "@/lib/video/model";
import { motionTemplates } from "@/video/registry";
import styles from "./template-library.module.css";

export function TemplateLibrary({ templates, userId }: { templates: TemplateRecord[]; userId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const system = Object.entries(motionTemplates);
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
  const card = (id: string, title: string, cover: string, duration: string, count: string, actions: React.ReactNode, label?: string) =>
    <article key={id} className={styles.card}>
      {/* The bundled covers are small and already optimized. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cover} alt="" width="420" height="280" />
      <h3>{title}</h3>
      <p className="muted">{[count, duration, label].filter(Boolean).join(" · ")}</p>
      <div className={styles.actions}>{actions}</div>
    </article>;

  return <>
    <div className="section-heading"><h2>Мои шаблоны</h2>
      <Link href="/studio/templates?edit=new" className={buttonVariants()}>Новый шаблон</Link></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!templates.length && <p className="studio-empty">Здесь будут ваши шаблоны.</p>}
    <div className={styles.cards}>{templates.map((template) => {
      const scenes = template.definition.scenes.map(({ scene }) => scene);
      return card(template.id, template.title, "/motion-materials-composition.png", `≈ ${(sceneTimelineLength(scenes) / 30).toFixed(1)} с`,
        `${scenes.length} сцен`, <>
          {!template.archived && <>
            <Button disabled={busy} onClick={() => void run(template, "video")}>Создать ролик</Button>
            <Link href={`/studio/templates?edit=${template.id}`} className={buttonVariants({ variant: "outline" })}>Редактировать</Link>
            <Button variant="ghost" disabled={busy} onClick={() => void run(template, "archive")}>В архив</Button>
          </>}
          <Link href={`/studio/templates?copy=${template.id}`} className={buttonVariants({ variant: "ghost" })}>Дублировать</Link>
        </>, template.archived ? "В архиве" : `v${template.version}`);
    })}</div>
    <section className="work-section"><h2>Системные шаблоны</h2>
      <div className={styles.cards}>{system.map(([id, template]) => card(id, template.title, template.cover,
        id === "clay-story" || id === "material-editorial" || id === "material-editorial-v2" || id === interiorTemplate
          ? "Длительность настраивается" : id === "materials-composition-2" ? "≈ 12,6 с" : "≈ 11–14 с",
        id === "clay-story" || id === "material-editorial" || id === "material-editorial-v2" || id === interiorTemplate
          ? "Количество сцен зависит от проекта" : `${systemStarter(id).length} сцен в заготовке`,
        id === interiorTemplate
          ? <span className="muted">Выбирается при монтаже видео</span>
          : <Link href={`/studio/templates?copy=${id}`} className={buttonVariants({ variant: "outline" })}>Создать заготовку</Link>))}</div>
    </section>
  </>;
}
