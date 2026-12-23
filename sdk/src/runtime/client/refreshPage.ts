import { createFromReadableStream } from "react-server-dom-webpack/client.browser";

import {
  isSameNavigationDocumentUrl,
  subscribeNavigationState,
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

/**
 * Requests the current page for `refresh()` and commits it.
 *
 * Follows a redirect with a full page load. Rejects without touching the page
 * if the request fails or the server answers with an error status. Does
 * nothing if the user navigates elsewhere in the meantime.
 */
export async function refreshPage({
  callServer,
  setRscPayload,
}: {
  callServer: CallServerCallback;
  setRscPayload: TransportContext["setRscPayload"];
}): Promise<void> {
  const pageUrl = new URL(window.location.href);
  const url = new URL(pageUrl.href);
  url.searchParams.set("__rsc", "");

  const hasNavigatedAway = () =>
    !isSameNavigationDocumentUrl(pageUrl, window.location.href);

  const abortController = new AbortController();
  const unsubscribe = subscribeNavigationState(() => {
    if (hasNavigatedAway()) {
      abortController.abort();
    }
  });

  try {
    while (!hasNavigatedAway()) {
      const payloadCountAtRequest = payloadCount;

      // A refresh must show current server data, so it skips the navigation
      // cache, and the browser's HTTP cache in case the page is cacheable.
      const response = await fetch(url, {
        method: "GET",
        redirect: "manual",
        cache: "reload",
        signal: abortController.signal,
      });

      if (hasNavigatedAway()) {
        return;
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

      // context(vhespanha, 22 Dec 2026): A server function or navigation
      // rendered while this response was on its way, possibly with newer data
      // (such as the row the user just added). Ask again instead of
      // overwriting it.
      if (payloadCount !== payloadCountAtRequest) {
        continue;
      }

      if (!hasNavigatedAway()) {
        setRscPayload(payload, { source: "refresh", href: pageUrl.href });
      }
      return;
    }
  } catch (error) {
    // The refresh no longer matters, whether it was aborted or failed.
    if (!hasNavigatedAway()) {
      throw error;
    }
  } finally {
    unsubscribe();
  }
}
