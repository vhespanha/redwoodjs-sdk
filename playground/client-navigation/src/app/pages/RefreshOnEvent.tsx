"use client";

import { useEffect } from "react";
import { refresh } from "rwsdk/client";

// Stands in for a server-event handler (SSE, WebSocket): refreshes the page
// when an "app:refresh" event is dispatched on window.
export function RefreshOnEvent() {
  useEffect(() => {
    const onRefresh = () => {
      refresh().catch(console.error);
    };
    window.addEventListener("app:refresh", onRefresh);
    return () => window.removeEventListener("app:refresh", onRefresh);
  }, []);

  return null;
}
