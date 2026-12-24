import { createFromReadableStream } from "react-server-dom-webpack/client.browser";

import {
  isSameNavigationDocumentUrl,
  subscribeNavigationStart,
} from "./navigationState.js";
import type {
  CallServerCallback,
  RscActionResponse,
  TransportContext,
} from "./types.js";

let payloadCount = 0;

/** Records that a payload was handed to React, so a refresh can detect it. */
export function countRscPayload() {
  payloadCount++;
}

// How often a refresh requests the page before it gives up, if every response
// is outdated by the time it arrives.
const MAX_REQUESTS_PER_REFRESH = 5;

/**
 * Requests the current page for `refresh()` and commits it.
 *
 * Follows a redirect with a full page load. Rejects without touching the page
 * if the request fails or the server answers with an error status. Does
 * nothing if the user navigates elsewhere in the meantime. If the app changes
 * the URL itself or another payload renders in the meantime, requests the page
 * again, up to `MAX_REQUESTS_PER_REFRESH` requests in total.
 */
export async function refreshPage({
  callServer,
  setRscPayload,
}: {
  callServer: CallServerCallback;
  setRscPayload: TransportContext["setRscPayload"];
}): Promise<void> {
  let pageUrl = new URL(window.location.href);

  // Only the SDK's own navigations discard a refresh. The app may change the
  // URL with the History API, for example to save a filter, and still needs
  // the new data.
  const abortController = new AbortController();
  const { signal } = abortController;
  const unsubscribe = subscribeNavigationStart((toUrl) => {
    if (!isSameNavigationDocumentUrl(pageUrl, toUrl)) {
      abortController.abort();
    }
  });

  // Returns whether the page must be requested again at a new URL.
  const followUrlChange = () => {
    const currentUrl = new URL(window.location.href);
    if (isSameNavigationDocumentUrl(pageUrl, currentUrl)) {
      return false;
    }

    pageUrl = currentUrl;
    return true;
  };

  try {
    for (let request = 1; request <= MAX_REQUESTS_PER_REFRESH; request++) {
      const payloadCountAtRequest = payloadCount;
      const url = new URL(pageUrl.href);
      url.searchParams.set("__rsc", "");

      // A refresh must show current server data, so it skips the navigation
      // cache, and the browser's HTTP cache in case the page is cacheable.
      const response = await fetch(url, {
        method: "GET",
        redirect: "manual",
        cache: "reload",
        signal,
      });

      signal.throwIfAborted();
      if (followUrlChange()) {
        // An error or redirect for the previous URL no longer matters either.
        response.body?.cancel().catch(() => {});
        continue;
      }

      // With `redirect: "manual"` the browser hides a redirect: its status
      // reads as 0 and its Location is missing. Load the page itself, so the
      // browser follows the redirect. The hash is dropped because replacing a
      // URL with itself only scrolls when it has one.
      if (response.type === "opaqueredirect") {
        pageUrl.hash = "";
        window.location.replace(pageUrl.href);
        return;
      }

      if (!response.ok) {
        throw new Error(
          `RedwoodSDK: refresh() failed, the server responded with status ${response.status}.`,
        );
      }

      // context(vhespanha, 22 Dec 2026): Receive the whole payload before
      // committing any of it. If the connection drops midway, the current
      // page stays instead of rendering the error. It also keeps refreshes
      // that follow each other closely from starving: a transition waits for
      // the content of visible Suspense boundaries, and a newer refresh would
      // restart that wait.
      const body = await response.blob();

      const payload = createFromReadableStream(body.stream(), {
        callServer,
      }) as Promise<RscActionResponse<unknown>>;
      await payload;

      signal.throwIfAborted();
      if (followUrlChange()) {
        continue;
      }

      // context(vhespanha, 22 Dec 2026): A server function or navigation
      // rendered while this response was on its way, possibly with newer data
      // (such as the row the user just added). Ask again instead of
      // overwriting it.
      if (payloadCount !== payloadCountAtRequest) {
        continue;
      }

      setRscPayload(payload, { source: "refresh", href: pageUrl.href });
      return;
    }

    throw new Error(
      `RedwoodSDK: refresh() gave up after ${MAX_REQUESTS_PER_REFRESH} requests, because the URL changed or something else rendered during each one.`,
    );
  } catch (error) {
    // The refresh no longer matters, whether it was aborted or failed.
    if (!signal.aborted) {
      throw error;
    }
  } finally {
    unsubscribe();
  }
}
