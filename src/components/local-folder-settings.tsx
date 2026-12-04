"use client";

import { FolderOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { connectMediaRoot, readMediaRoot, requestRootAccess, rootPermission, supportsMediaRoot, type MediaDirectory } from "@/lib/media-root";

type FolderStatus = { supported: boolean; root?: MediaDirectory; permission?: PermissionState };

export function LocalFolderSettings({ account }: { account: string }) {
  const [status, setStatus] = useState<FolderStatus>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();

  useEffect(() => {
    let active = true;
    async function load() {
      const supported = supportsMediaRoot();
      try {
        const root = await readMediaRoot(account);
        const permission = root ? await rootPermission(root) : undefined;
        if (active) setStatus({ supported, root, permission });
      } catch {
        if (active) {
          setStatus({ supported });
          setMessage({ text: "Не удалось прочитать настройки папки в браузере.", error: true });
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [account]);

  async function connect() {
    setBusy(true);
    setMessage(undefined);
    try {
      const root = await connectMediaRoot(account);
      setStatus({ supported: true, root, permission: await rootPermission(root) });
      setMessage({ text: "Рабочая папка подключена.", error: false });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setMessage({ text: error instanceof Error ? error.message : "Не удалось подключить папку.", error: true });
      }
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    const root = status?.root;
    if (!root) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await requestRootAccess(root, account);
      setStatus({ supported: true, root, permission: "granted" });
      setMessage({ text: "Доступ к папке восстановлен.", error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Не удалось восстановить доступ.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="work-section folder-settings" aria-labelledby="folder-settings-heading">
      <div className="section-heading"><h2 id="folder-settings-heading">Рабочая папка</h2></div>
      <p className="muted">Studio создаёт здесь папки пакетов и сохраняет локальные файлы материалов. Доступ подключается отдельно на каждом устройстве.</p>
      {status?.root && (
        <p className="folder-current"><FolderOpen size={20} /><strong>{status.root.name}</strong>
          <span>{status.permission === "granted" ? "Подключена" : "Нужно разрешение"}</span>
        </p>
      )}
      {status?.supported ? (
        <div className="studio-actions">
          {status.root && status.permission !== "granted" && (
            <Button disabled={busy} onClick={restore}>Восстановить доступ</Button>
          )}
          <Button variant={status.root ? "outline" : "default"} disabled={busy} onClick={connect}>
            {status.root ? "Сменить папку" : "Подключить папку"}
          </Button>
        </div>
      ) : status && (
        <p className="muted">Откройте приложение в Chrome или Edge для работы с папками. Выбор отдельных файлов остаётся доступен.</p>
      )}
      {message && <p className={message.error ? "form-error" : "editor-feedback"} role={message.error ? "alert" : "status"}>{message.text}</p>}
    </section>
  );
}
