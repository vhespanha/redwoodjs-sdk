import {
  type Page,
  poll,
  setupPlaygroundEnvironment,
  testDevAndDeploy,
  waitForHydration,
} from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

type TestContext = Parameters<Parameters<typeof testDevAndDeploy>[1]>[0];

// The /refresh page reads its "server data" from cookies, so each test needs
// its own browser context.
function withFreshPage(
  run: (page: TestContext["page"], url: string) => Promise<void>,
) {
  return async ({ browser, url }: TestContext) => {
    const context = await browser.createBrowserContext();
    try {
      await run(await context.newPage(), url);
    } finally {
      await context.close();
    }
  };
}

testDevAndDeploy(
  "refresh() re-renders the current page in place with new server data",
  withFreshPage(async (page, url) => {
    const refreshUrl = new URL("/refresh", url).href;
    await page.goto(refreshUrl);
    await waitForHydration(page);

    // The page prefetches itself. Wait until that payload is in the
    // navigation cache, so a refresh served from it would show stale data.
    await poll(async () => {
      const cached = await page.evaluate(async () => {
        const rscUrl = new URL("/refresh", location.href);
        rscUrl.searchParams.set("__rsc", "");
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          if (await cache.match(rscUrl.href)) {
            return true;
          }
        }
        return false;
      });
      expect(cached).toBe(true);
      return true;
    });
    expect(await page.$eval("#server-message", (el) => el.textContent)).toBe(
      "initial",
    );

    await page.focus("#refresh-input");
    await page.keyboard.type("draft");
    await page.evaluate(() => window.scrollTo(0, 1200));
    const historyLength = await page.evaluate(() => history.length);

    // New server data, then the refresh a server event would trigger.
    await page.evaluate(() => {
      document.cookie = "refresh-message=updated; path=/refresh";
      window.dispatchEvent(new Event("app:refresh"));
    });

    await poll(async () => {
      expect(await page.$eval("#server-message", (el) => el.textContent)).toBe(
        "updated",
      );
      return true;
    });

    expect(page.url()).toBe(refreshUrl);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    expect(await page.evaluate(() => window.scrollY)).toBe(1200);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(
      "refresh-input",
    );
    expect(
      await page.$eval(
        "#refresh-input",
        (el) => (el as HTMLInputElement).value,
      ),
    ).toBe("draft");
  }),
);

testDevAndDeploy(
  "refresh() keeps Suspense content visible while new data loads",
  withFreshPage(async (page, url) => {
    await page.goto(new URL("/refresh", url).href);
    await waitForHydration(page);

    const readDetails = () =>
      page.evaluate(() =>
        ["#server-details", "#client-details"].map(
          (selector) => document.querySelector(selector)?.textContent,
        ),
      );
    await poll(async () => {
      expect(await readDetails()).toEqual(["initial", "initial"]);
      expect(await page.$(".details-fallback")).toBeNull();
      return true;
    });

    // Record any fallback that appears from here on, however briefly.
    await page.evaluate(() => {
      const state = window as any;
      state.fallbackShown = false;
      new MutationObserver(() => {
        state.fallbackShown ||=
          document.querySelector(".details-fallback") !== null;
      }).observe(document.body, { childList: true, subtree: true });

      document.cookie = "refresh-message=updated; path=/refresh";
      window.dispatchEvent(new Event("app:refresh"));
    });

    await poll(async () => {
      expect(await readDetails()).toEqual(["updated", "updated"]);
      return true;
    });
    expect(await page.evaluate(() => (window as any).fallbackShown)).toBe(
      false,
    );
  }),
);

testDevAndDeploy(
  "refresh() rejects on a server error and leaves the page as it is",
  withFreshPage(async (page, url) => {
    await page.goto(new URL("/refresh", url).href);
    await waitForHydration(page);
    await page.focus("#refresh-input");
    await page.keyboard.type("draft");

    await page.evaluate(() => {
      document.cookie = "refresh-status=500; path=/refresh";
      window.dispatchEvent(new Event("app:refresh"));
    });

    await poll(async () => {
      expect(await page.$eval("body", (el) => el.textContent)).toContain(
        "status 500",
      );
      return true;
    });
    expect(
      await page.$eval(
        "#refresh-input",
        (el) => (el as HTMLInputElement).value,
      ),
    ).toBe("draft");
  }),
);

testDevAndDeploy(
  "refresh() follows a redirect from the server",
  withFreshPage(async (page, url) => {
    // The hash matters: assigning a URL that has one to `location.href` when
    // it is already the current URL only scrolls.
    await page.goto(new URL("/refresh#details", url).href);
    await waitForHydration(page);

    await page.evaluate(() => {
      document.cookie = "refresh-status=302; path=/refresh";
      window.dispatchEvent(new Event("app:refresh"));
    });

    await poll(async () => {
      expect(new URL(page.url()).pathname).toBe("/about");
      expect(await page.content()).toContain("About Page");
      return true;
    });
  }),
);

type HTTPRequest = Awaited<ReturnType<Page["waitForRequest"]>>;

// Starts a refresh and holds its first request, so a test can change the URL
// while the refresh is in flight.
async function refreshAndHold(page: Page) {
  let resolveHeld!: (request: HTTPRequest) => void;
  const held = new Promise<HTTPRequest>((resolve) => {
    resolveHeld = resolve;
  });
  let isHeld = false;

  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (!isHeld && new URL(request.url()).searchParams.has("__rsc")) {
      isHeld = true;
      resolveHeld(request);
      return;
    }
    void request.continue();
  });

  await page.evaluate(() => {
    document.cookie = "refresh-message=updated; path=/refresh";
    window.dispatchEvent(new Event("app:refresh"));
  });
  return await held;
}

testDevAndDeploy(
  "refresh() renders the new URL when the app changed it in the meantime",
  withFreshPage(async (page, url) => {
    await page.goto(new URL("/refresh", url).href);
    await waitForHydration(page);
    // Let the page's own prefetch finish, so the held request is the refresh.
    await page.waitForNetworkIdle();

    const request = await refreshAndHold(page);
    await page.evaluate(() => {
      history.pushState(null, "", "/refresh?filter=unread");
    });
    await request.continue();

    await poll(async () => {
      expect(await page.$eval("#server-message", (el) => el.textContent)).toBe(
        "updated",
      );
      expect(await page.$eval("#server-filter", (el) => el.textContent)).toBe(
        "unread",
      );
      return true;
    });
    expect(new URL(page.url()).search).toBe("?filter=unread");

    // The refreshed page must not stay under the previous URL.
    await page.evaluate(() => history.back());
    await poll(async () => {
      expect(await page.$eval("#server-filter", (el) => el.textContent)).toBe(
        "none",
      );
      return true;
    });
    expect(page.url()).toBe(new URL("/refresh", url).href);
  }),
);

testDevAndDeploy(
  "refresh() is discarded when the user navigates to another page",
  withFreshPage(async (page, url) => {
    await page.goto(new URL("/refresh", url).href);
    await waitForHydration(page);
    await page.waitForNetworkIdle();

    const request = await refreshAndHold(page);
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.href = "/about";
      document.body.appendChild(link);
      link.click();
    });
    await poll(async () => {
      expect(await page.$eval("h1", (el) => el.textContent)).toBe("About Page");
      return true;
    });

    // The navigation aborted the request.
    expect(request.failure()?.errorText).toBe("net::ERR_ABORTED");
    expect(new URL(page.url()).pathname).toBe("/about");
  }),
);
