import type { RequestInfo } from "rwsdk/worker";
import { Suspense } from "react";
import { ClientDetails } from "./ClientDetails";
import { RefreshOnEvent } from "./RefreshOnEvent";

// The "server data" comes from cookies so a test can change it between
// requests without any server-side state.
function readCookie(request: Request, name: string) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]!) : undefined;
}

// Lets a test make the server answer with an error or a redirect.
export function refreshResponse({ request }: RequestInfo) {
  const status = Number(readCookie(request, "refresh-status") ?? "200");

  if (status >= 300 && status < 400) {
    return new Response(null, { status, headers: { Location: "/about" } });
  }

  if (status >= 400) {
    return new Response("Server error", { status });
  }
}

async function ServerDetails({ message }: { message: string }) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  return <p id="server-details">{message}</p>;
}

export function Refresh({ request }: RequestInfo) {
  const message = readCookie(request, "refresh-message") ?? "initial";
  const filter = new URL(request.url).searchParams.get("filter") ?? "none";

  return (
    <main>
      {/* Prefetch the current page, so a refresh must not be answered from
          the navigation cache. */}
      <link rel="x-prefetch" href="/refresh" />
      <RefreshOnEvent />
      <h1>Refresh</h1>
      <input id="refresh-input" aria-label="Draft" />
      <p id="server-message">{message}</p>
      <p id="server-filter">{filter}</p>
      {/* Two sections that wait for new data on every refresh: one on the
          server, one in the browser. */}
      <Suspense fallback={<p className="details-fallback">Loading...</p>}>
        <ServerDetails message={message} />
      </Suspense>
      <Suspense fallback={<p className="details-fallback">Loading...</p>}>
        <ClientDetails message={message} />
      </Suspense>
      <div style={{ height: 3000 }} />
    </main>
  );
}
