import {
  type Page,
  poll,
  setupPlaygroundEnvironment,
  testDevAndDeploy,
  waitForHydration,
} from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

type HTTPRequest = Awaited<ReturnType<Page["waitForRequest"]>>;

// Regression tests for https://github.com/redwoodjs/sdk/issues/1318.
// A server function's response carries a re-render of the page it was called
// from. When the user has navigated to another page before the response
// arrives, it must not replace that page. Each test holds the server function
// request until the page is in the state under test, instead of relying on a
// slow server function.

async function openPage(page: Page, url: string) {
  await page.goto(`${url}/late-response`);
  await waitForHydration(page);
  // Lost on a full page load, kept on a client navigation.
  await page.evaluate(() => {
    (window as any).__sameDocument = true;
  });
}

async function callAndHold(page: Page, buttonSelector: string) {
  let resolveHeld!: (request: HTTPRequest) => void;
  const held = new Promise<HTTPRequest>((resolve) => {
    resolveHeld = resolve;
  });

  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (new URL(request.url()).searchParams.has("__rsc_action_id")) {
      resolveHeld(request);
      return;
    }
    void request.continue();
  });

  await page.click(buttonSelector);
  return await held;
}

async function expectHeading(page: Page, heading: string) {
  await poll(async () => {
    expect(await page.$eval("h1", (h1) => h1.textContent)).toBe(heading);
    return true;
  });
}

async function goToAbout(page: Page) {
  await page.click("#late-response-about-link");
  await expectHeading(page, "About Page");
}

async function expectOutcome(page: Page, outcome: string) {
  await poll(async () => {
    expect(await page.evaluate(() => window.__serverFunctionOutcome)).toBe(
      outcome,
    );
    return true;
  });
}

async function expectStillOnAbout(page: Page) {
  // Leave time for a wrong re-render, redirect or reload to happen.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  expect(new URL(page.url()).pathname).toBe("/about");
  expect(await page.$eval("h1", (h1) => h1.textContent)).toBe("About Page");
  expect(await page.evaluate(() => (window as any).__sameDocument)).toBe(true);
}

testDevAndDeploy(
  "a late re-render does not replace the page the user navigated to",
  async ({ page, url }) => {
    await openPage(page, url);
    const request = await callAndHold(page, "#save");
    await goToAbout(page);

    await request.continue();

    await expectOutcome(page, "resolved: save result");
    await expectStillOnAbout(page);
  },
);

testDevAndDeploy(
  "a late re-render does not replace the page after going back",
  async ({ page, url }) => {
    await page.goto(`${url}/about`);
    await waitForHydration(page);
    await page.evaluate(() => {
      (window as any).__sameDocument = true;
    });
    // `navigate()` is not reachable from here, so enter through a link.
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.href = "/late-response";
      document.body.appendChild(link);
      link.click();
    });
    await expectHeading(page, "Late Response Page");
    const request = await callAndHold(page, "#save");
    await page.evaluate(() => history.back());
    await expectHeading(page, "About Page");

    await request.continue();

    await expectOutcome(page, "resolved: save result");
    await expectStillOnAbout(page);
  },
);

testDevAndDeploy(
  "a late redirect is not followed or passed to onActionResponse",
  async ({ page, url }) => {
    await openPage(page, url);
    const request = await callAndHold(page, "#save-and-redirect");
    await goToAbout(page);

    await request.continue();

    await expectOutcome(page, "resolved: undefined");
    await expectStillOnAbout(page);
    expect(
      await page.evaluate(() => window.__actionResponseStatuses ?? []),
    ).toEqual([]);
  },
);

testDevAndDeploy(
  "a late error Response still reaches onActionResponse and the caller",
  async ({ page, url }) => {
    await openPage(page, url);
    const request = await callAndHold(page, "#save-forbidden");
    await goToAbout(page);

    await request.continue();

    await expectOutcome(page, "rejected: Server function returned status 403");
    await expectStillOnAbout(page);
    expect(
      await page.evaluate(() => window.__actionResponseStatuses ?? []),
    ).toEqual([403]);
  },
);

testDevAndDeploy(
  "a late failed request rejects instead of reloading the page",
  async ({ page, url }) => {
    await openPage(page, url);
    const request = await callAndHold(page, "#save");
    await goToAbout(page);

    await request.respond({ status: 500, body: "Internal Server Error" });

    await expectOutcome(
      page,
      "rejected: Server function request failed with status 500",
    );
    await expectStillOnAbout(page);
  },
);

testDevAndDeploy(
  "a late request redirected before the server function ran rejects",
  async ({ page, url }) => {
    await openPage(page, url);
    const request = await callAndHold(page, "#save");
    await goToAbout(page);

    await request.respond({
      status: 302,
      headers: { Location: "/list?v=b" },
    });

    await expectOutcome(
      page,
      "rejected: Server function request was redirected",
    );
    await expectStillOnAbout(page);
  },
);

async function expectPrefetchedPagesRetired(
  page: Page,
  url: string,
  release: (request: HTTPRequest) => Promise<void>,
  outcome: string,
) {
  await openPage(page, url);
  const request = await callAndHold(page, "#save");
  // The home page prefetches /about.
  await page.click("#late-response-home-link");
  await expectHeading(page, "Hello World");
  await poll(async () => {
    const isCached = await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        const requests = await (await caches.open(name)).keys();
        if (requests.some(({ url }) => new URL(url).pathname === "/about")) {
          return true;
        }
      }
      return false;
    });
    expect(isCached).toBe(true);
    return true;
  });

  await release(request);
  await expectOutcome(page, outcome);

  let fetchedAbout = false;
  page.on("request", (navigationRequest) => {
    if (new URL(navigationRequest.url()).pathname === "/about") {
      fetchedAbout = true;
    }
  });
  await page.click("#about-link");
  await expectHeading(page, "About Page");
  expect(fetchedAbout).toBe(true);
}

testDevAndDeploy(
  "a late response retires pages prefetched before it arrived",
  async ({ page, url }) => {
    await expectPrefetchedPagesRetired(
      page,
      url,
      (request) => request.continue(),
      "resolved: save result",
    );
  },
);

// The server function may have written data before the request failed.
testDevAndDeploy(
  "a late failed request retires pages prefetched before it arrived",
  async ({ page, url }) => {
    await expectPrefetchedPagesRetired(
      page,
      url,
      (request) => request.respond({ status: 500 }),
      "rejected: Server function request failed with status 500",
    );
  },
);

testDevAndDeploy(
  "a re-render still updates the page after the app calls history.replaceState",
  async ({ page, url }) => {
    await openPage(page, url);
    const request = await callAndHold(page, "#save");
    await page.evaluate(() =>
      history.replaceState(history.state, "", "/late-response?tab=2"),
    );

    await request.continue();

    await expectOutcome(page, "resolved: save result");
    await poll(async () => {
      expect(await page.$eval("#save-status", (p) => p.textContent)).toBe(
        "Saved",
      );
      return true;
    });
  },
);
