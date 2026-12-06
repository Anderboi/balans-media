"use client";

import { FolderOpen } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  connectMediaRoot, readMediaRoot, requestRootAccess, rootPermission, supportsMediaRoot, type MediaDirectory,
} from "@/lib/media-root";

export type WorkspaceFolderStatus = "loading" | "unsupported" | "disconnected" | "connected" | "permission" | "unavailable";

export function useWorkspaceFolder(account: string) {
  const [supported, setSupported] = useState<boolean>();
  const [root, setRoot] = useState<MediaDirectory>();
  const [permission, setPermission] = useState<PermissionState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      await Promise.resolve();
      const available = supportsMediaRoot();
      if (!active) return;
      setSupported(available);
      if (!available) return;
      try {
        const stored = await readMediaRoot(account);
        const state = stored ? await rootPermission(stored) : undefined;
        if (!active) return;
        setRoot(stored);
        setPermission(state);
      } catch {
        if (!active) return;
        setError("Не удалось прочитать рабочую папку. Подключите её заново.");
      }
    })();
    return () => { active = false; };
  }, [account]);

  const connect = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const next = await connectMediaRoot(account);
      setSupported(true);
      setRoot(next);
      setPermission(await rootPermission(next));
      return next;
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setError(reason instanceof Error ? reason.message : "Не удалось подключить папку.");
      }
      return null;
    } finally {
      setBusy(false);
    }
  }, [account]);

  const restore = useCallback(async () => {
    if (!root) return null;
    setBusy(true);
    setError("");
    try {
      await requestRootAccess(root, account);
      setPermission("granted");
      return root;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось восстановить доступ.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [account, root]);

  const ensure = useCallback(async () => {
    if (root && permission === "granted") return root;
    if (root) return restore();
    return connect();
  }, [connect, permission, restore, root]);

  const status: WorkspaceFolderStatus = supported === undefined ? "loading"
    : !supported ? "unsupported"
    : !root ? (error ? "unavailable" : "disconnected")
    : permission === "granted" ? "connected"
    : permission === "prompt" || permission === "denied" ? "permission" : "unavailable";

  return { supported, root, permission, busy, error, status, connect, restore, ensure };
}

export type WorkspaceFolderState = ReturnType<typeof useWorkspaceFolder>;

const labels: Record<WorkspaceFolderStatus, string> = {
  loading: "Проверка папки…",
  unsupported: "Недоступна в этом браузере",
  disconnected: "Не подключена",
  connected: "Подключена",
  permission: "Нужно разрешение",
  unavailable: "Недоступна",
};

export function WorkspaceFolderControl({ folder }: { folder: WorkspaceFolderState }) {
  const { root, status, busy, error, connect, restore } = folder;
  return <section className="workspace-folder-inline" aria-label="Рабочая папка">
    <div className="workspace-folder-inline-state">
      <FolderOpen size={18} aria-hidden />
      <strong>{root?.name ?? "Рабочая папка"}</strong>
      <span className="muted">{labels[status]}</span>
    </div>
    {status !== "unsupported" && status !== "loading" && <div className="studio-actions">
      {status === "permission" && <Button variant="outline" disabled={busy} onClick={() => void restore()}>Восстановить доступ</Button>}
      <Button variant="outline" disabled={busy} onClick={() => void connect()}>
        {busy ? "Подключение…" : root ? "Изменить папку" : "Подключить папку"}
      </Button>
    </div>}
    {status === "unsupported" && <p className="muted">Откройте редактор в Chrome или Edge; выбор отдельных файлов продолжает работать.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
