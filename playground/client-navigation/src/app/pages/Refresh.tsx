import type { RequestInfo } from "rwsdk/worker";
import { RefreshOnEvent } from "./RefreshOnEvent";

// The "server data" comes from a cookie so a test can change it between
// requests without any server-side state.
function readMessage(request: Request) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)refresh-message=([^;]*)/);
  return match ? decodeURIComponent(match[1]!) : "initial";
}

export function Refresh({ request }: RequestInfo) {
  return (
    <main>
      {/* Prefetch the current page, so a refresh must not be answered from
          the navigation cache. */}
      <link rel="x-prefetch" href="/refresh" />
      <RefreshOnEvent />
      <h1>Refresh</h1>
      <input id="refresh-input" aria-label="Draft" />
      <p id="server-message">{readMessage(request)}</p>
      <div style={{ height: 3000 }} />
    </main>
  );
}
