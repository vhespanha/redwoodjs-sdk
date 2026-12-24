"use client";

import { useEffect, useState } from "react";
import { refresh } from "rwsdk/client";

// Stands in for a server-event handler (SSE, WebSocket): refreshes the page
// when an "app:refresh" event is dispatched on window.
export function RefreshOnEvent() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onRefresh = () => {
      refresh().catch((error: Error) => setError(error.message));
    };
    window.addEventListener("app:refresh", onRefresh);
    return () => window.removeEventListener("app:refresh", onRefresh);
  }, []);

  return error && <p id="refresh-error">{error}</p>;
}
