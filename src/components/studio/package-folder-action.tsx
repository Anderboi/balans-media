"use client";

import { FolderPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { packagePath } from "@/lib/file-layout";
import { ensurePackageFolders, resolveMediaRoot } from "@/lib/media-root";

export function PackageFolderAction({ account, folder }: { account: string; folder: string }) {
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState<"done" | "access" | "error">();

  async function prepare() {
    setWorking(true);
    setStatus(undefined);
    try {
      const root = await resolveMediaRoot(account);
      if (!root) {
        setStatus("access");
        return;
      }
      await ensurePackageFolders(root, folder);
      setStatus("done");
    } catch {
      setStatus("error");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div>
      <Button variant="ghost" disabled={working} onClick={prepare}>
        <FolderPlus size={16} />{working ? "Готовим папки…" : "Создать папки"}
      </Button>
      {status === "access" && <p role="status"><Link className="section-link" href="/settings">Подключить папку в Настройках</Link></p>}
      {status === "error" && <p className="form-error" role="alert">Не удалось создать папки. Проверьте доступ в Настройках.</p>}
      {status === "done" && <p className="muted package-folder-path" role="status">{packagePath(folder).join(" / ")}</p>}
    </div>
  );
}
