"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { driveLinkSchema } from "@/lib/drive-link";

type PickerResult = { action: string; docs?: { id?: string; name?: string; url?: string }[] };
type PickerBuilder = {
  addView(view: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setOrigin(origin: string): PickerBuilder;
  setLocale(locale: string): PickerBuilder;
  setCallback(callback: (result: PickerResult) => void): PickerBuilder;
  build(): PickerDialog;
};
type PickerDialog = { setVisible(visible: boolean): void };
type GoogleWindow = Window & {
  gapi?: { load(name: string, callback: () => void): void };
  google?: {
    picker?: { PickerBuilder: new () => PickerBuilder; ViewId: { DOCS: string } };
    accounts?: { oauth2: { initTokenClient(config: {
      client_id: string; scope: string;
      callback(response: { access_token?: string }): void;
      error_callback(): void;
    }): { requestAccessToken(config: { prompt: string }): void } } };
  };
};

const clientId = process.env.NEXT_PUBLIC_GOOGLE_PICKER_CLIENT_ID;
const projectNumber = process.env.NEXT_PUBLIC_GOOGLE_PICKER_PROJECT_NUMBER;
const apiKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;

export function DrivePicker({ onPick, onError }: {
  onPick: (url: string, name: string) => void;
  onError: (message: string) => void;
}) {
  const [pickerReady, setPickerReady] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<PickerDialog | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      dialog.current?.setVisible(false);
    };
  }, []);

  if (!clientId || !projectNumber || !apiKey) return null;
  const unavailable = "Не удалось открыть Google Диск. Вставьте ссылку на файл или папку.";

  function open() {
    const google = (window as GoogleWindow).google;
    const picker = google?.picker;
    const auth = google?.accounts?.oauth2;
    if (!clientId || !projectNumber || !apiKey || !picker || !auth) return;
    const fail = () => {
      if (!mounted.current) return;
      setBusy(false);
      onError(unavailable);
    };
    setBusy(true);
    onError("");
    try {
      auth.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        error_callback: fail,
        callback: ({ access_token }) => {
          if (!mounted.current) return;
          if (!access_token) return fail();
          try {
            dialog.current = new picker.PickerBuilder()
              .addView(picker.ViewId.DOCS).setAppId(projectNumber).setDeveloperKey(apiKey)
              .setOAuthToken(access_token).setOrigin(window.location.origin).setLocale("ru")
              .setCallback(({ action, docs }) => {
                if (!mounted.current || (action !== "picked" && action !== "cancel")) return;
                setBusy(false);
                dialog.current = null;
                if (action === "cancel") return;
                const file = docs?.[0];
                const providedUrl = driveLinkSchema.safeParse(file?.url);
                const url = providedUrl.success ? providedUrl.data
                  : file?.id && /^[A-Za-z0-9_-]+$/.test(file.id) ? `https://drive.google.com/open?id=${file.id}` : null;
                if (url) onPick(url, file?.name ?? "");
                else fail();
              }).build();
            dialog.current.setVisible(true);
          } catch {
            fail();
          }
        },
      }).requestAccessToken({ prompt: "" });
    } catch {
      fail();
    }
  }

  return <>
    <Script src="https://apis.google.com/js/api.js" onReady={() => {
      (window as GoogleWindow).gapi?.load("picker", () => setPickerReady(true));
    }} onError={() => onError(unavailable)} />
    <Script src="https://accounts.google.com/gsi/client" onReady={() => setAuthReady(true)} onError={() => onError(unavailable)} />
    <Button variant="outline" disabled={busy || !pickerReady || !authReady} onClick={open}>Выбрать файл на Google Диске</Button>
  </>;
}
