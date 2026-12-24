import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createFromReadableStream } = vi.hoisted(() => ({
  createFromReadableStream: vi.fn(),
}));
vi.mock("react-server-dom-webpack/client.browser", () => ({
  createFromReadableStream,
}));

import {
  abortPendingNavigation,
  beginPendingNavigation,
} from "./navigationState";
import { countRscPayload, refreshPage } from "./refreshPage";

const href = "http://localhost/inbox?folder=all#row-5";

describe("refreshPage", () => {
  const setRscPayload = vi.fn();
  const replace = vi.fn();
  const fetch = vi.fn();
  const refresh = () => refreshPage({ callServer: vi.fn(), setRscPayload });
  const navigateTo = (url: string) => {
    window.location.href = url;
    beginPendingNavigation(url);
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("window", { location: { href, replace } });
    vi.stubGlobal("fetch", fetch);
    createFromReadableStream.mockImplementation(async (stream) => ({
      node: await new Response(stream).text(),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("commits the payload under its own source", async () => {
    fetch.mockResolvedValueOnce(new Response("page"));

    await refresh();

    expect(setRscPayload).toHaveBeenCalledExactlyOnceWith(expect.any(Promise), {
      source: "refresh",
      href,
    });
    expect(await setRscPayload.mock.calls[0]![0]).toEqual({ node: "page" });
  });

  it("rejects on an error status without committing or reloading", async () => {
    fetch.mockResolvedValueOnce(new Response("oops", { status: 500 }));

    await expect(refresh()).rejects.toThrow("status 500");
    expect(setRscPayload).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("loads the page to follow a redirect the browser reports as status 0", async () => {
    fetch.mockResolvedValueOnce({
      type: "opaqueredirect",
      status: 0,
      ok: false,
    });

    await refresh();

    expect(replace).toHaveBeenCalledExactlyOnceWith(
      "http://localhost/inbox?folder=all",
    );
    expect(setRscPayload).not.toHaveBeenCalled();
  });

  it("rejects without committing when the connection drops midway", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("half a pa"));
        controller.error(new TypeError("network error"));
      },
    });
    fetch.mockResolvedValueOnce(new Response(body));

    await expect(refresh()).rejects.toThrow("network error");
    expect(setRscPayload).not.toHaveBeenCalled();
  });

  it("requests again when another payload rendered in the meantime", async () => {
    fetch.mockImplementationOnce(async () => {
      countRscPayload();
      return new Response("before the server function");
    });
    fetch.mockResolvedValueOnce(new Response("after the server function"));

    await refresh();

    expect(setRscPayload).toHaveBeenCalledTimes(1);
    expect(await setRscPayload.mock.calls[0]![0]).toEqual({
      node: "after the server function",
    });
  });

  // The app changed the URL itself, for example to save a filter.
  const appUrl = "http://localhost/inbox?folder=unread";
  const appSetsUrl = (url: string) => {
    window.location.href = url;
  };

  it.each([200, 500])(
    "requests the new URL when the app changed it before a %i response",
    async (status) => {
      fetch.mockImplementationOnce(async () => {
        appSetsUrl(appUrl);
        return new Response("old URL", { status });
      });
      fetch.mockResolvedValueOnce(new Response("new URL"));

      await refresh();

      expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
        "http://localhost/inbox?folder=all&__rsc=#row-5",
        "http://localhost/inbox?folder=unread&__rsc=",
      ]);
      expect(setRscPayload).toHaveBeenCalledExactlyOnceWith(
        expect.any(Promise),
        { source: "refresh", href: appUrl },
      );
      expect(await setRscPayload.mock.calls[0]![0]).toEqual({
        node: "new URL",
      });
    },
  );

  it("requests the new URL when the app changed it while the body was being received", async () => {
    const body = new ReadableStream(
      {
        async pull(controller) {
          appSetsUrl(appUrl);
          controller.enqueue(new TextEncoder().encode("old URL"));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    fetch.mockResolvedValueOnce(new Response(body));
    fetch.mockResolvedValueOnce(new Response("new URL"));

    await refresh();

    expect(setRscPayload).toHaveBeenCalledTimes(1);
    expect(await setRscPayload.mock.calls[0]![0]).toEqual({ node: "new URL" });
  });

  it("does not request again when only the hash changed", async () => {
    fetch.mockImplementationOnce(async () => {
      appSetsUrl("http://localhost/inbox?folder=all#row-6");
      return new Response("page");
    });

    await refresh();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(setRscPayload).toHaveBeenCalledTimes(1);
  });

  const appChangesUrl = (request: number) =>
    appSetsUrl(`http://localhost/inbox?request=${request}`);

  it.each([
    ["the app keeps changing the URL", appChangesUrl],
    ["other payloads keep rendering", countRscPayload],
    [
      "both keep happening in turn",
      (request: number) =>
        request % 2 ? appChangesUrl(request) : countRscPayload(),
    ],
  ])("rejects after five requests when %s", async (_reason, duringRequest) => {
    let requests = 0;
    fetch.mockImplementation(async () => {
      if (++requests > 50) {
        throw new Error("requested without end");
      }
      duringRequest(requests);
      return new Response("page");
    });

    await expect(refresh()).rejects.toThrow("gave up after 5 requests");
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(setRscPayload).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("commits the fifth request when nothing changed during it", async () => {
    let requests = 0;
    fetch.mockImplementation(async () => {
      if (++requests < 5) {
        countRscPayload();
      }
      return new Response(`request ${requests}`);
    });

    await refresh();

    expect(setRscPayload).toHaveBeenCalledTimes(1);
    expect(await setRscPayload.mock.calls[0]![0]).toEqual({
      node: "request 5",
    });
  });

  it.each([200, 500])(
    "ignores a %i response once the user has navigated away",
    async (status) => {
      fetch.mockImplementationOnce(async () => {
        navigateTo("http://localhost/sent");
        return new Response("page", { status });
      });

      await refresh();

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(setRscPayload).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
    },
  );

  it("aborts the request when the user navigates away", async () => {
    fetch.mockImplementationOnce(
      (_url, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => {
          signal!.addEventListener("abort", () => reject(signal!.reason));
        }),
    );

    const done = refresh();
    navigateTo("http://localhost/sent");

    await expect(done).resolves.toBeUndefined();
    expect(setRscPayload).not.toHaveBeenCalled();
  });

  it("stays discarded when that navigation is aborted", async () => {
    fetch.mockImplementationOnce(async () => {
      navigateTo("http://localhost/sent");
      abortPendingNavigation();
      return new Response("page");
    });

    await refresh();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(setRscPayload).not.toHaveBeenCalled();
  });
});
