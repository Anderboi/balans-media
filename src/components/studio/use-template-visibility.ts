"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  parseHiddenTemplates, serializeHiddenTemplates, templateVisibilityStorageKey, toggleHiddenTemplate,
} from "@/lib/video/template-visibility";

const visibilityEvent = "balans:template-visibility-change";

export function useTemplateVisibility(userId: string, workspaceId?: string) {
  const key = useMemo(() => templateVisibilityStorageKey(userId, workspaceId), [userId, workspaceId]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const hiddenRef = useRef<ReadonlySet<string>>(hidden);

  useEffect(() => {
    function read() {
      try {
        hiddenRef.current = new Set(parseHiddenTemplates(window.localStorage.getItem(key)));
        setHidden(hiddenRef.current);
      } catch {
        // Keep the in-memory value when storage is unavailable.
      }
    }
    read();
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) read();
    }
    function onLocal(event: Event) {
      if ((event as CustomEvent<string>).detail === key) read();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener(visibilityEvent, onLocal);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(visibilityEvent, onLocal);
    };
  }, [key]);

  const toggle = useCallback((templateId: string) => {
    const next = toggleHiddenTemplate(hiddenRef.current, templateId);
    hiddenRef.current = new Set(next);
    setHidden(hiddenRef.current);
    try {
      window.localStorage.setItem(key, serializeHiddenTemplates(next));
    } catch {
      // The preference remains in memory when storage is unavailable.
    }
    window.dispatchEvent(new CustomEvent(visibilityEvent, { detail: key }));
  }, [key]);

  return { hidden, toggle };
}
