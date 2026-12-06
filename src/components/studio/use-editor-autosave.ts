"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  removeLocalDraft, writeLocalDraft, type LocalDraftIdentity,
} from "@/lib/video/local-draft";

export type EditorSaveStatus = "idle" | "saving" | "saved" | "local" | "error" | "conflict";
type SaveResult = { revision: number } | { error: string };

type Options<T> = {
  identity: LocalDraftIdentity;
  value: T;
  revision: number;
  enabled: boolean;
  save: (value: T, revision: number) => Promise<SaveResult>;
  onRevision?: (revision: number) => void;
  onSaved?: (value: T, revision: number) => void;
  localDelay?: number;
  serverDelay?: number;
};

export function useEditorAutosave<T>({
  identity, value, revision, enabled, save, onRevision, onSaved,
  localDelay = 600, serverDelay = 1500,
}: Options<T>) {
  const [status, setStatus] = useState<EditorSaveStatus>("saved");
  const [message, setMessage] = useState("");
  const valueRef = useRef(value);
  const revisionRef = useRef(revision);
  const identityRef = useRef(identity);
  const enabledRef = useRef(enabled);
  const saveRef = useRef(save);
  const onRevisionRef = useRef(onRevision);
  const onSavedRef = useRef(onSaved);
  const lastSyncedRef = useRef(JSON.stringify(value));
  const savingRef = useRef(false);
  const queuedRef = useRef(false);
  const mountedRef = useRef(true);
  const localTimer = useRef<number | undefined>(undefined);
  const serverTimer = useRef<number | undefined>(undefined);
  const runRef = useRef<() => Promise<boolean>>(async () => false);

  useEffect(() => {
    valueRef.current = value;
    identityRef.current = identity;
    enabledRef.current = enabled;
    saveRef.current = save;
    onRevisionRef.current = onRevision;
    onSavedRef.current = onSaved;
    if (revision > revisionRef.current) revisionRef.current = revision;
  }, [enabled, identity, onRevision, onSaved, revision, save, value]);

  const clearTimers = useCallback(() => {
    if (localTimer.current) clearTimeout(localTimer.current);
    if (serverTimer.current) clearTimeout(serverTimer.current);
    localTimer.current = undefined;
    serverTimer.current = undefined;
  }, []);

  const persistLocal = useCallback(async (snapshot: T, baseRevision: number, json: string) => {
    try {
      await writeLocalDraft(identityRef.current, baseRevision, snapshot);
      if (mountedRef.current && !savingRef.current && JSON.stringify(valueRef.current) === json) {
        setStatus("local");
      }
    } catch {
      if (!mountedRef.current) return;
      setStatus("error");
      setMessage("Не удалось сохранить локальный черновик. Проверьте доступ к хранилищу браузера.");
    }
  }, []);

  const runSave = useCallback(async () => {
    if (!mountedRef.current || !enabledRef.current) return false;
    if (savingRef.current) {
      queuedRef.current = true;
      return false;
    }
    const snapshot = valueRef.current;
    const json = JSON.stringify(snapshot);
    if (json === lastSyncedRef.current) {
      setStatus((current) => current === "conflict" || current === "error" ? current : "saved");
      return true;
    }
    savingRef.current = true;
    setStatus("saving");
    setMessage("");
    try {
      const result = await saveRef.current(snapshot, revisionRef.current);
      if (!mountedRef.current) return false;
      if ("error" in result) {
        const conflict = /изменил|другой вклад|конфликт|revision|version|свеж/i.test(result.error);
        setStatus(conflict ? "conflict" : "error");
        setMessage(result.error);
        return false;
      }
      if (result.revision >= revisionRef.current) {
        revisionRef.current = result.revision;
        onRevisionRef.current?.(result.revision);
      }
      lastSyncedRef.current = json;
      onSavedRef.current?.(snapshot, result.revision);
      await removeLocalDraft(identityRef.current).catch(() => undefined);
      if (JSON.stringify(valueRef.current) === json) {
        setStatus("saved");
      } else {
        setStatus("local");
        queuedRef.current = true;
      }
      return true;
    } catch (reason) {
      if (mountedRef.current) {
        setStatus("error");
        setMessage(reason instanceof Error ? reason.message : "Не удалось синхронизировать проект.");
      }
      return false;
    } finally {
      savingRef.current = false;
      if (queuedRef.current && mountedRef.current) {
        queuedRef.current = false;
        window.setTimeout(() => { void runRef.current(); }, 0);
      }
    }
  }, []);

  useEffect(() => {
    runRef.current = runSave;
  }, [runSave]);

  useEffect(() => {
    mountedRef.current = true;
    const json = JSON.stringify(value);
    if (json === lastSyncedRef.current) return;
    if (localTimer.current) clearTimeout(localTimer.current);
    if (serverTimer.current) clearTimeout(serverTimer.current);
    localTimer.current = window.setTimeout(() => {
      void persistLocal(valueRef.current, revisionRef.current, JSON.stringify(valueRef.current));
    }, localDelay);
    if (enabled) {
      serverTimer.current = window.setTimeout(() => { void runSave(); }, serverDelay);
    }
    return () => {
      if (localTimer.current) clearTimeout(localTimer.current);
      if (serverTimer.current) clearTimeout(serverTimer.current);
    };
  }, [enabled, localDelay, persistLocal, runSave, serverDelay, value]);

  useEffect(() => {
    const onPageHide = () => {
      if (JSON.stringify(valueRef.current) !== lastSyncedRef.current) {
        void writeLocalDraft(identityRef.current, revisionRef.current, valueRef.current).catch(() => undefined);
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      onPageHide();
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  const saveNow = useCallback(async () => {
    clearTimers();
    return runSave();
  }, [clearTimers, runSave]);

  const markCurrentAsSaved = useCallback(() => {
    clearTimers();
    lastSyncedRef.current = JSON.stringify(valueRef.current);
    void removeLocalDraft(identityRef.current).catch(() => undefined);
    setStatus("saved");
    setMessage("");
  }, [clearTimers]);

  return { status, message, saveNow, markCurrentAsSaved, saving: status === "saving" };
}
