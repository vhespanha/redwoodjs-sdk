<!-- Primary source, exported 2026-12-21 from https://claude.ai/artifact/49iLC53ABmCkVJQ4wzbNVL. Fork-only. -->


# RedwoodSDK: findings worth contributing upstream
2026-12-22 · Vinicius Hespanha

## Context
Fourteen findings from raingear’s RedwoodSDK spike are worth sending upstream: 3 bugs, 4 missing features, 2 starter-template fixes and 5 documentation gaps. Each was hit while building a real app, then checked against the `rwsdk` 1.7.8 source in `dist/runtime`.

- **The app:** a webmail UI with sign-in, three panes (Folders, message list, reader), Compose with an attachment, server functions posting to a Durable Object, and SSE live updates. Core flows must work without JS.

- **Versions:** `rwsdk` 1.7.8, React 19.3.1, `@cloudflare/vite-plugin` 1.72.3, Vite 8.2.6, wrangler 4.176.2, workerd 1.20261217.1, Vitest 5.1.2 with `@cloudflare/vitest-plugin` 1.13.0.

- **How it was tested:** 46 Playwright browser checks, with JS on and off, on plain workerd behind Caddy TLS and on `wrangler dev`; 5 Vitest tests against the built Worker.

- **Primary source:** the spike’s `README.md`, `src/client.tsx`, `src/app/lib/http.ts`, `src/worker.tsx` and `src/app/headers.ts` on the `prototype/redwoodsdk-spike` branch of `vhespanha/raingear`. Each item below quotes the relevant code, so this page stands on its own.
Not checked yet: whether any item is already reported upstream or fixed after 1.7.8. Search `redwoodjs/sdk` issues before filing.

## Summary
The stale server-function re-render (B1) and the missing no-JS redirect (F1) matter most: the first loses a user’s click, the second makes every no-JS form post land on a 200 instead of a redirect. Impact is for an app like raingear, where forms must work without JS.
| # | Finding | Kind | Impact | Send as |
|---|---|---|---|---|
| B1 | A server function’s re-render is committed after the user has navigated away | Bug | High | Issue with repro, then PR |
| B2 | The `/assets/` check matches the whole URL, query string included | Bug | Medium | PR |
| B3 | Every CSS edit logs “Directive scan failed”; token edits take ~1.5 s | Bug | Low | Issue |
| F1 | No redirect that works for both no-JS document POSTs and JS calls | Feature | High | Issue (design), then PR |
| F2 | Server-function redirects do a full page load with JS on | Feature | Medium | Issue or PR |
| F3 | No refresh API to re-render the current page in place | Feature | Medium | Issue |
| F4 | A form-action server function returning a `Response` doesn’t type-check | Feature | Low | PR (types) |
| S1 | Starter `Referrer-Policy: no-referrer` makes Chromium send `Origin: null` | Starter | High | PR |
| S2 | Starter CSP blocks `data:` images | Starter | Low | PR |
| D1 | `allowedOrigins` is needed behind a TLS-terminating proxy | Docs | Medium | Docs PR |
| D2 | Cookies must be set through `requestInfo.response` | Docs | Medium | Docs PR |
| D3 | `#hydrate-root` sits in the height chain | Docs | Low | Docs PR |
| D4 | The URL changes before the new page renders | Docs | Low | Docs PR |
| D5 | Self-hosting on plain workerd | Docs | Medium | Docs PR (guide) |

## Bugs

### B1. A server function’s re-render is committed after the user has navigated away
A slow server function can throw away a navigation the user made after calling it. Every server function re-renders the page it was called from, and the client commits that tree with no staleness check.
**Where:** `dist/runtime/client/client.js`. `discardStaleNavigationResponse()` returns `false` unless `source === "navigation"`, so for `source === "action"` the payload always reaches `transportContext.setRscPayload(...)`. If the action then returns a redirect, the client follows it as well.
**Repro:**

- On a list page, submit a form whose server function takes ~1 s (raingear: Move a message to another Folder).

- Before it returns, click a link to another page (raingear: open a message).

- The message page renders, then the Move’s re-render replaces it, and the redirect lands the user on `/f/inbox?moved=1`. The click is lost.
Without a redirect the wrong tree is still committed; in the spike an SSE-driven refresh happened to correct it soon after.
**Workaround in the spike (`src/client.tsx`):** drop the response in `handleResponse` when the page it was called from is no longer the current URL. `response.url` still carries `__rsc_action_id`, so action responses can be told apart.

```ts
const pageKey = (u: URL) => {
  const q = new URLSearchParams(u.search);
  q.delete("__rsc");
  q.delete("__rsc_action_id");
  q.sort();
  return `${u.pathname}?${q}`;
};

const nav = initClientNavigation();
initClient({
  handleResponse(res) {
    const from = new URL(res.url);
    if (from.searchParams.has("__rsc_action_id") && pageKey(from) !== pageKey(new URL(location.href))) {
      return false; // the user has moved on: don't commit this page
    }
    return nav.handleResponse(res);
  },
  onHydrated: nav.onHydrated,
});
```
**Suggested fix:** apply the same staleness check to `source === "action"`. When the user has navigated since the call, skip `setRscPayload` and the redirect, but still resolve the call’s promise with `actionResult`, so `useActionState` and callers get their value. The workaround drops the result too, because `handleResponse` can only stop everything.

### B2. The `/assets/` check matches the whole URL, query string included
Any URL containing `/assets/` anywhere is sent to `env.ASSETS`, and it returns a 500 when that binding doesn’t exist.
**Where:** `dist/runtime/worker.js`:

```js
if (request.url.includes("/assets/")) {
  const url = new URL(request.url);
  url.pathname = url.pathname.slice("/assets/".length);
  return env.ASSETS.fetch(new Request(url.toString(), request));
}
```

- `/search?q=/assets/x` matches, and the pathname is then sliced as if it started with `/assets/`.

- With no `ASSETS` binding (self-hosting on plain workerd, where a reverse proxy serves the built files), `env.ASSETS.fetch` throws, so every match is a 500, including a stale chunk URL after a deploy.
**Suggested fix:** match `url.pathname.startsWith("/assets/")`, and fall through or return a 404 when `env.ASSETS` is absent.
**Workaround in the spike (`src/worker.tsx`):** a wrapper `fetch` runs before `app.fetch`. It must copy RedwoodSDK’s exact test; matching only the pathname still let `?q=/assets/x` reach the 500.

```ts
if (req.url.includes("/assets/") && !env.ASSETS) return new Response("not found", { status: 404 });
```

### B3. Every CSS edit logs “Directive scan failed”
In `vite dev`, every edit to the app stylesheet logs `Directive scan failed … styles.css cannot be marked as external`. The edit still applies.

- **Setup:** Tailwind 4.3.5 via `@tailwindcss/vite`, with the stylesheet imported as `import styles from "./styles.css?url"` in `Document` and linked with `<link rel="stylesheet">`, as in the starter.

- **Timing:** editing a CSS custom property (a theme token) takes ~1.5 s to show, while a new Tailwind utility in a component shows in ~110 ms. The slow token edit may be a separate cause; it wasn’t isolated.
Worth an issue with a minimal repro from the starter. The log suggests the directive scanner treats a `?url` CSS import as a module it should scan.

## Missing features

### F1. A redirect that works with and without JS
A server function has no single way to redirect that works for both a no-JS document POST and a JS call. A returned `Response` only reaches the JS client. A no-JS form POST gets a 200 and the re-rendered current page, so the browser shows the form page again and a refresh re-posts it.
**Workaround in the spike (`src/app/lib/http.ts`):** set a real `303` on the page response for document POSTs, which have no `__rsc_action_id`, and also return the `Response` for the JS client.

```ts
import { requestInfo } from "rwsdk/worker";

export function redirect(location: string): never {
  const { request, response } = requestInfo;
  if (!new URL(request.url).searchParams.has("__rsc_action_id")) {
    response.status = 303;
    response.headers.set("location", location);
  }
  return new Response(null, { status: 303, headers: { location } }) as never;
}
```
With it, sign-in, Move, Delete, sign-out and Send gave real 303s without JS and client navigations with JS.
**Suggested feature:** export `redirect()` from `rwsdk/worker` with this behaviour, documented as the way to end a form-action server function. No-JS forms are new in 1.7.6/1.7.7, so this is the natural next step. Typing it `never` (or making it throw a redirect signal) also fixes F4.

### F2. Server-function redirects should navigate on the client
With JS on, a server function’s redirect does a full page load. In `dist/runtime/client/client.js`, `processActionResponse` sets `window.location.href = location` unless the `onActionResponse` hook returns `true`. A full load drops client state (open menus, toasts, scroll in panes) and refetches everything.
**Workaround in the spike (`src/client.tsx`):**

```ts
initClient({
  onActionResponse({ status, headers }) {
    if (status >= 300 && status < 400 && headers.location) {
      void navigate(headers.location, { history: "push" });
      return true;
    }
    return false;
  },
});
```
**Suggested change:** make a client `navigate()` the default for same-origin redirects, keeping `window.location` for other origins. The page re-render that the server function sent is still committed first, then thrown away by the navigation. A smarter default would skip that commit when the response is a redirect.

### F3. A refresh API that re-renders the current page in place
RedwoodSDK has no `refresh()` or `revalidate()`. An app that updates on server events (raingear’s new mail over SSE) needs one. The spike calls `navigate()` with the current URL:

```ts
navigate(location.pathname + location.search, {
  history: "replace",
  info: { scrollToTop: false },
});
```
This works well. No history entry is added, focus, list scroll, pane scroll and an open iframe all survive, and a slow refresh that loses the race to a click is discarded, because its `source` is `"navigation"`. A median refresh took 8 ms on workerd with a ~57 KiB RSC payload.
**Suggested feature:** export `refresh()` from `rwsdk/client` as this call, and document it next to realtime. Users shouldn’t have to know which `navigate()` options make it safe.

### F4. A form-action server function returning a `Response` doesn’t type-check
React’s types give a `<form action>` function a `void` return. A server function that returns a `Response` to redirect is therefore a type error when passed to `action`, even though RedwoodSDK handles the returned value. The spike types its `redirect()` as `never` to get past this.
**Suggested fix:** solved by F1 if `redirect()` is typed `never`. Otherwise, document the pattern, or ship a helper type for form-action server functions.

## Starter template fixes
Both fixes are one-line changes to the starter’s `setCommonHeaders()` middleware (`src/app/headers.ts`).

### S1. `Referrer-Policy: no-referrer` breaks the Origin check on form POSTs
Under `Referrer-Policy: no-referrer`, Chromium sends `Origin: null` on form POSTs. RedwoodSDK’s own server-function check (`validateSameOrigin` in `dist/runtime/register/methodEnforcer.js`) then returns `403 Origin not allowed`, so a no-JS form against a server function fails out of the box. Any app-level Origin check fails the same way.
**Suggested fix:**

```ts
response.headers.set("Referrer-Policy", "same-origin");
```
`same-origin` still sends no referrer to other sites. Firefox and Safari weren’t tested; worth checking both in the PR.

### S2. The starter CSP blocks `data:` images
The starter’s `Content-Security-Policy` doesn’t allow `data:` images. Component libraries draw small icons that way. coss ui’s native checkbox tick is a `data:` SVG, and it disappeared until the spike added:

```
img-src 'self' data:;
```
This is a judgement call for the maintainers: a stricter default is defensible. At least, a comment in the starter’s CSP would save the debugging.

## Documentation gaps

### D1. `allowedOrigins` behind a TLS-terminating proxy
Behind a proxy that terminates TLS (Caddy, nginx, a load balancer), every server function returns `403 Origin not allowed`. `validateSameOrigin` compares the browser’s `Origin` (`https://mail.example.com`) with `new URL(request.url).origin`, which the Worker sees as `http://…`.
The fix is already supported, just not obvious. Reading `env` at module scope works:

```ts
import { env } from "cloudflare:workers";

export const app = defineApp([/* routes */], {
  allowedOrigins: [env.PUBLIC_ORIGIN],
});
```
Worth a paragraph in the security or deployment docs.

### D2. Cookies must be set through `requestInfo.response`
A `Set-Cookie` header on a `Response` returned from a server function is dropped. The only path that worked, with JS on or off, was:

```ts
requestInfo.response.headers.append("set-cookie", value);
```
Sign-in is the first thing most apps build, so this belongs in the server functions docs, with a no-JS sign-in example.

### D3. `#hydrate-root` sits in the height chain
RedwoodSDK wraps the page in `<div id="hydrate-root">` inside `<body>` (`dist/runtime/render/assembleDocument.js`). App-shell layouts that chain `height: 100%` from `html` and `body` lose it there, so inner panes stop being scroll containers. One line fixes it:

```css
#hydrate-root { height: 100%; }
```
Worth a note in the Document docs.

### D4. The URL changes before the new page renders
On client navigation, RedwoodSDK pushes the history entry and then fetches the page, so `location` changes before the content does. React Router does the opposite. Playwright tests that `waitForURL()` and then read the page see the old content, and need to wait for an element of the new page instead. A sentence in the navigation docs or the testing guide would cover it.

### D5. Self-hosting on plain workerd
A RedwoodSDK app runs on plain `workerd serve`, without `--experimental`, behind a reverse proxy, from the same `wrangler.jsonc` used for `wrangler dev` and deploy. The spike passed all 46 browser checks there. None of it is documented. The steps:

- **Prune the build config.** `@cloudflare/vite-plugin` v1 writes `dist/worker/wrangler.json` with tool-only keys (`configPath`, `userConfigPath`, `dev`, …) that workerd rejects. Copy only the keys workerd accepts:

```js
// scripts/prune-wrangler.mjs, run after `vite build`
import { readFileSync, writeFileSync } from "node:fs";
const KEEP = ["name", "main", "no_bundle", "compatibility_date", "compatibility_flags", "durable_objects", "migrations", "vars"];
const full = JSON.parse(readFileSync("dist/worker/wrangler.json", "utf8"));
const pruned = Object.fromEntries(KEEP.filter((k) => k in full).map((k) => [k, full[k]]));
writeFileSync("dist/worker/workerd.json", JSON.stringify(pruned, null, 2));
```

- **Serve static files from the proxy.** Dropping `assets` from the pruned config is what lets workerd run without `--experimental`. The proxy serves `dist/client`. Keeping `no_bundle` means workerd needs no esbuild.

- **Guard `/assets/`.** With no `ASSETS` binding, see B2.

- **Set `allowedOrigins`.** The proxy terminates TLS, see D1.

- **Flush SSE.** Streaming responses need `flush_interval -1` in Caddy.

- **Run:** `workerd serve dist/worker/workerd.json --data-dir=<dir>`. Durable Objects exported from the Worker entry persist SQLite to the data directory.
Testing against the built Worker also worked with no wrapper entry: `cloudflareTest({ main: "./dist/worker/index.js" })` from `@cloudflare/vitest-plugin`. The config pruning is arguably a Cloudflare Vite plugin issue, but RedwoodSDK users meet it first.

## Not for RedwoodSDK
These came up in the same spike but belong to raingear or to another project.
Finding
Where it belongs
Why
raingear’s own Origin check on every non-GET request
raingear
App policy. It also covers plain POST routes that RedwoodSDK’s server-function check doesn’t see.
A framework-free Worker `fetch` that routes `/events` and `/body/:uid` to a Durable Object before `app.fetch`
raingear
RedwoodSDK’s `route()` could do it. raingear keeps it outside the framework so that switching frameworks stays cheap.
The SSE hook that turns server events into refreshes
raingear
App-specific. Only the refresh call is general (F3).
The shadcn CLI appends a `.dark { … }` block on every registry add
shadcn / coss ui
Not RedwoodSDK code. It hits anyone using `prefers-color-scheme` instead of a `.dark` class.
workerd keeps serving an open SSE stream after SIGTERM and doesn’t exit
workerd
Happens with any framework. Self-hosters need a stop timeout until workerd ends streams on shutdown.
The Vite plugin’s build `wrangler.json` has keys plain workerd rejects
`@cloudflare/vite-plugin`
Root cause of the pruning step in D5.
The first edit after starting `vite dev` takes ~1.8 s
Vite
Dependency optimisation, not RedwoodSDK.

