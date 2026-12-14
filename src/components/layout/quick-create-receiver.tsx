"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";

export type QuickCreateKind = "idea" | "material" | "video";

interface QuickCreateReceiverProps {
  scope: "ideas" | "studio";
  onCreate: (kind: QuickCreateKind) => void;
}

function QuickCreateListener({ scope, onCreate }: QuickCreateReceiverProps) {
  const params = useSearchParams();

  const kind = params?.get("quickCreate");
  const request = params?.get("quickRequest");

  useEffect(() => {
    if (kind !== "idea" && kind !== "material" && kind !== "video") {
      return;
    }

    if (scope === "ideas" && kind !== "idea") {
      return;
    }

    if (scope === "studio" && kind === "idea") {
      return;
    }

    const url = new URL(window.location.href);

    const expectedPath = scope === "ideas" ? "/ideas" : "/studio";

    if (url.pathname.replace(/\/$/, "") !== expectedPath) {
      return;
    }

    if (
      url.searchParams.get("quickCreate") !== kind ||
      url.searchParams.get("quickRequest") !== request
    ) {
      return;
    }

    // Consume the action once.
    url.searchParams.delete("quickCreate");
    url.searchParams.delete("quickRequest");

    window.history.replaceState(null, "", url.pathname + url.search + url.hash);

    onCreate(kind);
  }, [kind, request, scope, onCreate]);

  return null;
}

export function QuickCreateReceiver(props: QuickCreateReceiverProps) {
  return (
    <Suspense fallback={null}>
      <QuickCreateListener {...props} />
    </Suspense>
  );
}
