"use client";

import { useEffect, useRef, useState } from "react";
import { MontageThumbnail } from "./montage-thumbnail";
import { Button } from "@/components/ui/button";
import { videoAccept } from "@/lib/video/browser-assets";
import { storeSlideSources } from "@/lib/carousel-files";
import { chooseSourceFolder, scanSources } from "@/lib/video/scan-sources";
import { problemLabels, type SourceProblem } from "@/lib/video/source-recovery";
import type { MissingSource } from "@/lib/video/edit-plan";
import type { VideoAsset } from "@/lib/video/model";

type Scan = Awaited<ReturnType<typeof scanSources>>;
function MatchPreview({ file, kind }: { file: File; kind: VideoAsset["kind"] }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    const url = URL.createObjectURL(file);
    queueMicrotask(() => { if (live) setSrc(url); });
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [file]);
  if (!src) return null;
  return kind === "audio" ? <audio className="my-1 max-w-full" controls preload="none" src={src} aria-label={file.name} />
    : <MontageThumbnail src={src} kind={kind} />;
}

type Props = {
  userId: string; itemId: string; assets: VideoAsset[]; sources: MissingSource[];
  issues: Record<string, SourceProblem>; disabled: boolean;
  onRestore: (files: Record<string, File>, message: string) => void;
  onRetry: () => void;
  onReplace: (asset: VideoAsset, file: File) => void;
};

export function ReselectSource({ asset, disabled, onReplace }: Pick<Props, "disabled" | "onReplace"> & { asset: VideoAsset }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <Button variant="outline" disabled={disabled} aria-label={"Выбрать заново " + asset.name}
      onClick={() => input.current?.click()}>Выбрать файл заново</Button>
    <input type="file" hidden ref={input} accept={videoAccept(asset.kind === "audio" ? "music" : asset.kind === "image" ? "images" : "scenes")}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) onReplace(asset, file);
      }} />
  </>;
}

export function SourceRecovery(props: Props) {
  const absent = new Set(props.sources.map(({ id }) => id));
  const missing = props.assets.filter(({ id }) => absent.has(id));
  if (!missing.length) return null;
  return <FolderSearch key={JSON.stringify(missing)} {...props} assets={missing} />;
}

function FolderSearch({ userId, itemId, assets, sources, issues, disabled, onRestore, onRetry, onReplace }: Props) {
  const [scan, setScan] = useState<Scan>();
  const [phase, setPhase] = useState<"search" | "save">();
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const busy = disabled || !!phase;
  useEffect(() => () => controller.current?.abort(), []);

  async function search(files?: File[]) {
    if (controller.current || busy) return;
    const task = new AbortController();
    controller.current = task;
    setError("");
    try {
      const choice = files ?? chooseSourceFolder();
      if (!choice) {
        input.current?.setAttribute("webkitdirectory", "");
        input.current?.click();
        return;
      }
      const folder = await choice;
      task.signal.throwIfAborted();
      setPhase("search");
      setScan(undefined);
      const results = await scanSources(assets, folder, task.signal);
      setScan(results);
    } catch (cause) {
      if (!task.signal.aborted && !(cause instanceof DOMException && cause.name === "AbortError")) {
        setError("Не удалось прочитать папку. Проверьте доступ и выберите папку с исходниками.");
      }
    } finally {
      controller.current = null;
      setPhase(undefined);
    }
  }

  const matches = scan?.rows.flatMap(({ asset, selected }) =>
    selected ? [{ id: asset.id, source: { file: selected.file } }] : []) ?? [];

  async function apply() {
    if (busy || controller.current || !matches.length) return;
    const task = new AbortController();
    controller.current = task;
    setError("");
    setPhase("save");
    try {
      for (const match of matches) await match.source.file.slice(0, 1).arrayBuffer();
      task.signal.throwIfAborted();
      await storeSlideSources(userId, itemId, matches);
      if (!task.signal.aborted) onRestore(Object.fromEntries(matches.map(({ id, source }) => [id, source.file])),
        "Восстановлено исходников: " + matches.length + " из " + assets.length + ". Копии сохранены в этом браузере.");
    } catch {
      setError("Не удалось сохранить копии. Проверьте доступ к файлам и свободное место в браузере. Повторите поиск.");
    } finally {
      controller.current = null;
      setPhase(undefined);
    }
  }

  return <section className="my-4 rounded-xl border border-amber-700/40 bg-amber-50/40 p-4" aria-label="Восстановление исходников">
    <h2 className="font-semibold">Недоступно исходников · {assets.length}</h2>
    <p className="mt-1 text-sm">Выберите папку с оригиналами. Поиск охватит вложенные папки. Рабочая папка и настройки монтажа сохранятся.</p>
    <div className="studio-actions my-3">
      <Button disabled={busy} onClick={() => void search()}>{scan ? "Выбрать другую папку" : "Найти в папке"}</Button>
      <Button variant="outline" disabled={busy} onClick={onRetry}>Проверить снова</Button>
      {phase === "search" && <Button variant="ghost" onClick={() => controller.current?.abort()}>Остановить</Button>}
      <input type="file" multiple hidden ref={input} onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        if (files.length) void search(files);
      }} />
    </div>
    <p role="status" className="text-sm">{phase === "search" ? "Ищем и проверяем файлы…" : phase === "save" ? "Сохраняем копии…"
      : scan ? "Выбрано " + matches.length + " из " + assets.length + ". Проверьте файлы. Совпадение имени и параметров не гарантирует одинаковое содержимое."
      : "Файлы останутся на устройстве. В браузере сохранятся только выбранные копии."}</p>
    {!!scan?.skipped && <p role="alert">Пропущено недоступных папок: {scan.skipped}</p>}
    <details key={scan ? "found" : "missing"} open={!!scan} className="my-2 text-sm">
      <summary className="cursor-pointer">{scan ? "Результаты поиска" : "Какие файлы нужны"}</summary>
      <ul className="mt-2 max-h-80 overflow-auto">
        {assets.map((asset, index) => {
          const row = scan?.rows[index];
          const source = sources.find(({ id }) => id === asset.id);
          const issue = issues[asset.id];
          return <li className="border-t py-2 break-all" key={asset.id}>
            <div className="flex flex-wrap items-center gap-2">
              {row?.selected && <MatchPreview file={row.selected.file} kind={asset.kind} />}
              <span className="min-w-0 flex-1"><strong>{source?.references.join(", ") || "Исходник"}</strong> · {asset.relativePath ?? asset.name}</span>
            </div>
            <ReselectSource asset={asset} disabled={busy} onReplace={onReplace} />
            {!row ? <p className="muted">{issue ? problemLabels[issue] : "Файл недоступен на этом устройстве"}</p>
              : !row.choices.length ? <p className="form-error">{row.reason}</p>
              : <select className="block w-full max-w-full rounded-lg border p-2" disabled={busy}
                  aria-label={"Файл для " + asset.name + " · " + (index + 1)} value={row.selected ? row.choices.indexOf(row.selected) : -1}
                  onChange={(event) => {
                    const selected = row.choices[Number(event.target.value)];
                    if (scan) setScan({ ...scan, rows: scan.rows.map((entry) => entry === row ? { ...entry, selected } : entry) });
                  }}>
                  <option value={-1}>{row.choices.length > 1 ? "Несколько совпадений · выбрать или пропустить" : "Пропустить"}</option>
                  {row.choices.map((choice, i) => <option key={i} value={i}>{choice.path}</option>)}
                </select>}
          </li>;
        })}
      </ul>
    </details>
    {scan && <Button disabled={busy || !matches.length} onClick={apply}>Восстановить · {matches.length}</Button>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
