import {
  onNavigationCommit,
  preloadFromLinkTags,
  type NavigationCache,
  type NavigationCacheStorage,
} from "./navigationCache.js";
import {
  abortPendingNavigation,
  beginPendingNavigation,
  commitPendingNavigation,
  configureNavigationRecovery,
  getNavigationSnapshot,
  isPendingNavigationCommit,
  isSameNavigationDocumentUrl,
  notifyNavigationStart,
  recoverFromNavigationError,
  type NavigationErrorArgs,
  type NavigationTimeoutArgs,
} from "./navigationState.js";
import {
  createScrollRestoration,
  type ScrollRestorationController,
} from "./scrollRestoration.js";
import type { RscPayloadMeta } from "./types.js";

export type { NavigationCache, NavigationCacheStorage };

export interface ClientNavigationOptions {
  onNavigate?: () => Promise<void> | void;
  scrollToTop?: boolean;
  scrollBehavior?: "auto" | "smooth" | "instant";
  cacheStorage?: NavigationCacheStorage;
  /**
   * Called for navigation events that would otherwise be handled by client
   * navigation (anchor clicks, `navigate()` calls, and popstate / back-forward
   * navigations). Return `true` to intercept the navigation and perform a soft
   * (RSC) navigation, or `false` to let the browser perform a full document load.
   */
  shouldIntercept?: (args: {
    toUrl: URL;
    fromUrl: URL;
    element?: HTMLElement | Element;
  }) => boolean;
  /**
   * Milliseconds a navigation may stay uncommitted before the framework
   * recovers by hard-navigating to the pending URL. Unset or 0 disables
   * the watchdog (default: disabled).
   */
  navigationTimeoutMs?: number;
  /**
   * Recovery handler invoked when a navigation exceeds
   * `navigationTimeoutMs` without committing. Defaults to a hard navigation
   * to the pending URL. Has no effect unless `navigationTimeoutMs` is set.
   */
  onNavigationTimeout?: (args: NavigationTimeoutArgs) => void;
  /**
   * Recovery handler invoked when a navigation throws (failed fetch or
   * failed payload decode). Defaults to a hard navigation to the intended
   * URL, logged with the original error.
   */
  onNavigationError?: (args: NavigationErrorArgs) => void;
}

function shouldInterceptNavigation(
  opts: ClientNavigationOptions,
  toUrl: URL,
  fromUrl: URL,
  element?: HTMLElement | Element,
): boolean {
  if (opts.shouldIntercept) {
    return opts.shouldIntercept({ toUrl, fromUrl, element });
  }
  return true;
}

function isAbsoluteHref(href: string) {
  try {
    new URL(href);
    return true;
  } catch {
    return false;
  }
}

function isClientNavigationHref(href: string) {
  let url: URL;

  try {
    url = new URL(href, window.location.href);
  } catch {
    return false;
  }

  const isHttp = url.protocol === "http:" || url.protocol === "https:";
  const isSameOrigin = url.origin === window.location.origin;

  if (!isHttp || !isSameOrigin) {
    return false;
  }

  if (isAbsoluteHref(href)) {
    // context(chrsnym, 4 Sep 2026): Keep absolute HTTP(S) links as full page
    // loads, even when they point to this app.
    return false;
  }

  return true;
}

export function validateClickEvent(event: MouseEvent, target: HTMLElement) {
  // should this only work for left click?
  if (event.button !== 0) {
    return false;
  }

  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    return false;
  }

  const link = target.closest("a");

  if (!link) {
    return false;
  }

  const href = link.getAttribute("href");
  if (!href) {
    return false;
  }

  if (href.includes("#")) {
    return false;
  }

  // Skip if target="_blank" or similar
  if (link.target && link.target !== "_self") {
    return false;
  }

  if (!isClientNavigationHref(href)) {
    return false;
  }

  // Skip if download attribute
  if (link.hasAttribute("download")) {
    return false;
  }

  return true;
}

let IS_CLIENT_NAVIGATION = false;

let clientNavigationOptions: ClientNavigationOptions = {};
let scrollRestoration: ScrollRestorationController | null = null;
let currentPathKey: string | null = null;
let currentUrl: URL | null = null;

function getLocationPathKey() {
  return `${window.location.pathname ?? ""}${window.location.search ?? ""}`;
}

function getUrlPathKey(url: URL) {
  return `${url.pathname ?? ""}${url.search ?? ""}` || getLocationPathKey();
}

export interface NavigateOptions {
  history?: "push" | "replace";
  onNavigate?: () => Promise<void> | void;
  info?: {
    scrollToTop?: boolean;
    scrollBehavior?: "auto" | "smooth" | "instant";
  };
}

export async function navigate(
  href: string,
  options: NavigateOptions = { history: "push" },
) {
  const toUrl = new URL(href, window.location.href);

  if (!IS_CLIENT_NAVIGATION) {
    notifyNavigationStart(toUrl);
    window.location.href = href;
    return;
  }

  const fromUrl = currentUrl ?? new URL(window.location.href);

  if (
    clientNavigationOptions.shouldIntercept &&
    !shouldInterceptNavigation(clientNavigationOptions, toUrl, fromUrl)
  ) {
    notifyNavigationStart(toUrl);
    if (options.history === "replace") {
      window.location.replace(href);
    } else {
      window.location.href = href;
    }
    return;
  }

  const url = toUrl;

  const scrollToTop = options.info?.scrollToTop ?? true;
  const scrollBehavior = (options.info?.scrollBehavior ??
    "instant") as ScrollBehavior;
  const nextScrollPosition = scrollToTop
    ? { x: 0, y: 0 }
    : { x: window.scrollX, y: window.scrollY };

  if (options.history === "push") {
    scrollRestoration?.pushEntry(href, url, nextScrollPosition);
  } else {
    scrollRestoration?.replaceEntry(href, url, nextScrollPosition);
  }
  currentPathKey = getUrlPathKey(url);

  if (scrollToTop) {
    scrollRestoration?.setPendingScroll({
      ...nextScrollPosition,
      behavior: scrollBehavior,
    });
  } else {
    scrollRestoration?.recordCurrentPosition(window.scrollX, window.scrollY);
  }

  const pendingNavigation = beginPendingNavigation(url);

  try {
    await options.onNavigate?.();

    await globalThis.__rsc_callServer(null, null, "navigation");
    currentUrl = url;
  } catch (error) {
    abortPendingNavigation(pendingNavigation.id);
    // context(justinvdm, 30 Jul 2026): The navigation failed after history
    // and currentPathKey were already advanced. Repair the bookkeeping so a
    // later popstate to the failed target is not swallowed as a hash-only
    // change, then start recovery before preserving the existing rejection
    // contract — a stranded URL with no recovery is strictly worse.
    const committedUrl = getNavigationSnapshot().currentUrl;
    currentPathKey = getUrlPathKey(committedUrl);
    currentUrl = committedUrl;
    recoverFromNavigationError({ error, href: url.href });
    throw error;
  }
}

/**
 * Re-renders the current page in place with fresh data from the server.
 *
 * Use it when server data changes outside of a navigation or server function,
 * for example on a realtime, Server-Sent Events or WebSocket message.
 *
 * The URL and history stay as they are. Client state that React keeps across
 * renders survives: scroll position, focus, form input and component state.
 * Content inside Suspense boundaries stays visible while its new data loads.
 * The response is never taken from the navigation prefetch cache. If the user
 * navigates elsewhere while a refresh is in flight, the refresh is discarded;
 * a refresh called during a navigation waits for it. If the app changes the URL
 * itself, for example with `history.replaceState`, the page is requested again
 * at the new URL. It is also requested again if a server function re-renders it
 * in the meantime. Calls made while a refresh is in flight are combined into one
 * more refresh after it, so the page ends up with data requested after the last
 * call.
 *
 * The promise resolves once the whole new payload has been received. It rejects,
 * leaving the page as it is, if the request fails, if the server responds with
 * an HTTP error status, if the URL changes or something else renders during
 * each of five requests, or if called before the page has hydrated. A redirect
 * response is followed with a full page load.
 *
 * @example
 * import { refresh } from "rwsdk/client";
 *
 * // In a client component, after hydration:
 * const events = new EventSource("/events");
 * events.addEventListener("message", () => {
 *   refresh().catch(console.error);
 * });
 */
export function refresh(): Promise<void> {
  if (!activeRefresh) {
    activeRefresh = refreshCurrentPage().finally(() => {
      activeRefresh = null;
    });
    return activeRefresh;
  }

  // context(vhespanha, 22 Dec 2026): Every refresh requests the same URL, so
  // the stale-response checks (which compare URLs) cannot tell an older
  // refresh from a newer one. Run one at a time: calls made meanwhile share a
  // single follow-up refresh that starts once the active one settles.
  queuedRefresh ??= activeRefresh
    .catch(() => {})
    .then(() => {
      queuedRefresh = null;
      return refresh();
    });
  return queuedRefresh;
}

let activeRefresh: Promise<void> | null = null;
let queuedRefresh: Promise<void> | null = null;

async function refreshCurrentPage() {
  if (!globalThis.__rw?.hydrated) {
    // Before hydration the client cannot commit a payload, so the fetched
    // page would be dropped without a word.
    throw new Error(
      "RedwoodSDK: refresh() was called before the page hydrated. Call it once the page is interactive, for example from an event handler.",
    );
  }

  // Every refresh requests the current URL, the same URL as a pending
  // navigation that already changed it (or a back/forward to it). The
  // stale-response checks compare URLs, so let that navigation settle first;
  // otherwise its older payload could commit after the refresh.
  let pending = getNavigationSnapshot().pending;
  while (pending) {
    await pending.promise;
    pending = getNavigationSnapshot().pending;
  }

  // context(vhespanha, 22 Dec 2026): Not a navigate() to the current URL: a
  // refresh adds no history entry, shows no navigation loading UI, and does
  // not hard-reload (losing form input) when the request fails or
  // shouldIntercept rejects the URL. Its own source keeps it out of the
  // prefetch cache, which may hold an older copy of the current page (a
  // layout often prefetches every section).
  await globalThis.__rsc_callServer(null, null, "refresh", "GET");
}

/**
 * Initializes client-side navigation for Single Page App (SPA) behavior.
 *
 * Intercepts clicks on internal links and fetches page content without full-page reloads.
 * Returns handleResponse and onHydrated functions to pass to initClient.
 *
 * @param opts.scrollToTop - Scroll to top after navigation (default: true)
 * @param opts.scrollBehavior - How to scroll: 'instant', 'smooth', or 'auto' (default: 'instant')
 * @param opts.onNavigate - Callback executed after history push but before RSC fetch
 *
 * @example
 * // Basic usage
 * import { initClient, initClientNavigation } from "rwsdk/client";
 *
 * const { handleResponse, onHydrated } = initClientNavigation();
 * initClient({ handleResponse, onHydrated });
 *
 * @example
 * // With custom scroll behavior
 * const { handleResponse, onHydrated } = initClientNavigation({
 *   scrollBehavior: "smooth",
 *   scrollToTop: true,
 * });
 * initClient({ handleResponse, onHydrated });
 *
 * @example
 * // Preserve scroll position (e.g., for infinite scroll)
 * const { handleResponse, onHydrated } = initClientNavigation({
 *   scrollToTop: false,
 * });
 * initClient({ handleResponse, onHydrated });
 *
 * @example
 * // With navigation callback
 * const { handleResponse, onHydrated } = initClientNavigation({
 *   onNavigate: () => {
 *     console.log("Navigating to:", window.location.href);
 *   },
 * });
 * initClient({ handleResponse, onHydrated });
 */
export function initClientNavigation(opts: ClientNavigationOptions = {}) {
  IS_CLIENT_NAVIGATION = true;
  clientNavigationOptions = opts;
  configureNavigationRecovery({
    timeoutMs: opts.navigationTimeoutMs,
    onTimeout: opts.onNavigationTimeout,
    onError: opts.onNavigationError,
  });
  scrollRestoration = createScrollRestoration();
  scrollRestoration.initialize();
  currentPathKey = getLocationPathKey();
  currentUrl = new URL(window.location.href);

  document.addEventListener(
    "click",
    async function handleClickEvent(event: MouseEvent) {
      if (!validateClickEvent(event, event.target as HTMLElement)) {
        return;
      }

      const el = event.target as HTMLElement;
      const a = el.closest("a") as HTMLAnchorElement;
      const href = a.getAttribute("href") as string;
      const fromUrl = currentUrl ?? new URL(window.location.href);
      const toUrl = new URL(href, window.location.href);

      if (
        a.hasAttribute("data-reload") ||
        !shouldInterceptNavigation(opts, toUrl, fromUrl, a)
      ) {
        return;
      }

      event.preventDefault();

      await navigate(href, { history: "push", onNavigate: opts.onNavigate });
      currentUrl = toUrl;
    },
    true,
  );

  window.addEventListener("popstate", async function handlePopState() {
    const nextPathKey = getLocationPathKey();
    const isHashOnlyChange = nextPathKey === currentPathKey;
    currentPathKey = nextPathKey;

    if (isHashOnlyChange) {
      return;
    }

    const fromUrl = currentUrl ?? new URL(window.location.href);
    const toUrl = new URL(window.location.href);

    if (!shouldInterceptNavigation(opts, toUrl, fromUrl)) {
      // Let the browser finish the back/forward navigation as a full document
      // load so the target's Document and client program are loaded fresh.
      // A refresh in flight must not render the target into this document.
      notifyNavigationStart(toUrl);
      window.location.href = window.location.href;
      return;
    }

    currentUrl = toUrl;

    scrollRestoration?.restorePopStateScroll();
    const pendingNavigation = beginPendingNavigation(window.location.href);

    try {
      await opts.onNavigate?.();
      await globalThis.__rsc_callServer(null, null, "navigation");
    } catch (error) {
      abortPendingNavigation(pendingNavigation.id);
      // context(justinvdm, 30 Jul 2026): Same failure repair as navigate() —
      // the browser already changed the URL, so recover to the (now current)
      // location and restore the bookkeeping for retries. Rethrowing keeps
      // the existing failure semantics after recovery starts.
      const committedUrl = getNavigationSnapshot().currentUrl;
      currentPathKey = getUrlPathKey(committedUrl);
      currentUrl = committedUrl;
      recoverFromNavigationError({ error, href: window.location.href });
      throw error;
    }
  });

  // Track the user's scroll position in memory so back/forward navigation can
  // restore it after the RSC payload commits. Avoid writing on every scroll via
  // history.replaceState because browsers throttle frequent history updates.
  window.addEventListener(
    "scroll",
    () => {
      scrollRestoration?.recordCurrentPosition(window.scrollX, window.scrollY);
    },
    { passive: true },
  );

  let didFlushForHiddenPage = false;
  function flushForPageLifecycle() {
    if (didFlushForHiddenPage) {
      return;
    }

    didFlushForHiddenPage = true;
    scrollRestoration?.flushCurrentPositionToHistoryState();
  }

  window.addEventListener("pagehide", flushForPageLifecycle);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushForPageLifecycle();
    } else {
      didFlushForHiddenPage = false;
    }
  });

  function handleResponse(response: Response): boolean {
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("Location");
      if (location) {
        abortPendingNavigation();
        window.location.href = location;
        return false;
      }
    }

    if (!response.ok) {
      // Redirect to the current page (window.location) to show the error
      // This means the page that produced the error is called twice.
      abortPendingNavigation();
      window.location.href = window.location.href;
      return false;
    }
    return true;
  }

  // Store cacheStorage globally for use in client.tsx
  if (opts.cacheStorage && typeof globalThis !== "undefined") {
    (globalThis as any).__rsc_cacheStorage = opts.cacheStorage;
  }

  function onHydrated(meta?: RscPayloadMeta) {
    // Apply any pending scroll intent once the relevant DOM has committed. For
    // navigation payloads, ignore stale/superseded commits whose href no longer
    // matches the pending navigation target.
    const shouldCommitPendingNavigation = !meta || meta.source === "navigation";
    const isMatchingNavigationCommit =
      shouldCommitPendingNavigation && isPendingNavigationCommit(meta?.href);

    if (!meta || meta.source === "initial" || isMatchingNavigationCommit) {
      scrollRestoration?.applyPendingScroll();
    }

    // Resolve NavigationPending boundaries only for navigation payloads. If a
    // custom transport does not provide metadata, fall back to the historical
    // onHydrated behavior and treat the commit as the pending navigation.
    if (isMatchingNavigationCommit) {
      commitPendingNavigation(meta?.href);
    }

    // A refresh may have rendered a URL the app set with `history.pushState`.
    // Record it, or going back would look like a hash-only change and leave the
    // refreshed page under the previous URL. Skip it if a navigation has moved
    // on since the refresh.
    if (
      meta?.source === "refresh" &&
      meta.href &&
      isSameNavigationDocumentUrl(meta.href, window.location.href)
    ) {
      currentUrl = new URL(meta.href);
      currentPathKey = getUrlPathKey(currentUrl);
    }

    // After each RSC hydration/update, increment generation and evict old caches,
    // then warm the navigation cache based on any <link rel="x-prefetch"> tags
    // rendered for the current location.
    onNavigationCommit(undefined, opts.cacheStorage);
    void preloadFromLinkTags(
      undefined,
      undefined,
      opts.cacheStorage,
      opts.shouldIntercept,
    );
  }

  // Return callbacks for use with initClient
  return {
    handleResponse,
    onHydrated,
  };
}
