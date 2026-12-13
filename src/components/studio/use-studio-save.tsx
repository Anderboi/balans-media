"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { draftPreview, forgetBackup, readBackups, type Backup } from "@/lib/studio-drafts";
import { networkMessage } from "@/lib/studio-save";

export type SaveState = "saving" | "waiting" | "failed" | "recover" | "clean";

export function useStudioSave<T extends object>({
  prefix, writer, value, confirmed, revision, commit, restore, blocked = false, invalid = "",
}: {
  prefix: string; writer: string; value: T; confirmed: T; revision: number;
  commit: () => Promise<string | null | undefined>; restore: (value: T) => void;
  blocked?: boolean; invalid?: string;
}) {
  const [base] = useState(confirmed);
  const [copies, setCopies] = useState<Backup<T>[]>([]);
  const [readError, setReadError] = useState(false);
  const [localError, setLocalError] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ value: T; message: string }>();
  const writing = useRef(false);
  const own = prefix + writer;
  const restored = useRef<Backup<T>[]>([]);
  const dirty = value !== confirmed;
  const error = dirty ? invalid || (failure?.value === value ? failure.message : "") : "";
  const ready = !blocked && dirty && !invalid && !pending;
  const run = useRef({ commit, value, ready });
  useLayoutEffect(() => { run.current = { commit, value, ready }; });

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        setCopies(readBackups(localStorage, prefix, base).filter((copy) => copy.key !== own));
      } catch { setReadError(true); }
    });
    return () => { active = false; };
  }, [prefix, base, own]);

  // Persist before navigation, independently of the debounced network request.
  useLayoutEffect(() => {
    let failed = false;
    try {
      if (dirty) {
        localStorage.setItem(own, JSON.stringify({ value, revision, time: Date.now() }));
      } else {
        localStorage.removeItem(own);
        for (const copy of restored.current) forgetBackup(localStorage, copy);
        restored.current = [];
      }
    } catch { failed = true; }
    let active = true;
    queueMicrotask(() => { if (active) setLocalError(failed); });
    return () => { active = false; };
  }, [dirty, value, revision, own]);

  const save = useCallback(async () => {
    if (!ready || writing.current || !run.current.ready || run.current.value !== value) return;
    writing.current = true;
    setPending(true);
    setFailure(undefined);
    try {
      const message = await run.current.commit();
      if (message) setFailure({ value, message });
    } catch {
      setFailure({ value, message: networkMessage });
    } finally {
      writing.current = false;
      setPending(false);
    }
  }, [ready, value]);

  useEffect(() => {
    if (!ready) return;
    const retry = () => { void save(); };
    const timer = error ? undefined : window.setTimeout(retry, 900);
    window.addEventListener("online", retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
    };
  }, [ready, error, save]);

  const state: SaveState = pending ? "saving" : error ? "failed" : dirty ? "waiting" : copies.length ? "recover" : "clean";
  const warning = localError || readError ? "Локальная копия недоступна. Не закрывайте страницу до сохранения." : "";
  const recovery = copies.map((copy) => {
    const conflict = copy.revision !== revision;
    return <div key={copy.key} className="local-draft" role="status">
      <p>Черновик на этом устройстве от {new Date(copy.time).toLocaleString("ru-RU")}.
        {conflict && " Версия на сервере изменилась. Проверьте черновик перед заменой."}</p>
      <details><summary>Посмотреть черновик</summary>
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{draftPreview(copy.value) || "Пустой текст"}</pre>
      </details>
      <div className="studio-actions">
        <Button disabled={pending || dirty || blocked} onClick={() => {
          if (conflict && !window.confirm("Заменить текущие поля содержимым черновика? Изменения сохранятся на сервере.")) return;
          restored.current.push(copy);
          restore(copy.value);
          setCopies((items) => items.filter((item) => item !== copy));
        }}>Восстановить черновик</Button>
        <Button variant="ghost" onClick={() => {
          if (!window.confirm("Удалить эту локальную копию?")) return;
          try {
            forgetBackup(localStorage, copy);
            setCopies((items) => items.filter((item) => item !== copy));
          } catch { setLocalError(true); }
        }}>Удалить копию</Button>
      </div>
    </div>;
  });
  return { state, dirty, pending, save, ready, error, warning, recovery };
}

export function useLeaveWarning(unsafe: boolean) {
  useEffect(() => {
    if (!unsafe) return;
    function unload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    function follow(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link.origin !== location.origin ||
          (link.pathname === location.pathname && link.search === location.search)) return;
      if (!window.confirm("Не все изменения сохранены на сервере. Покинуть редактор?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", follow, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", follow, true);
    };
  }, [unsafe]);
}
