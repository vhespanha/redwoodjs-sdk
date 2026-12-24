import {
  type Page,
  poll,
  setupPlaygroundEnvironment,
  testDevAndDeploy,
  waitForHydration,
} from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

// A client navigation that cannot be rendered in place falls back to a full
// page load. When the URL has a hash, assigning it to `window.location` again
// only scrolls, which would leave the old page on screen under the new URL.

async function openHashNavigation(page: Page, url: string) {
  await page.goto(new URL("/hash-navigation", url).href);
  await waitForHydration(page);
  return page.evaluate(() => window.history.length);
}

async function expectPageAtDetails(
  page: Page,
  { title, path }: { title: string; path: string },
) {
  await poll(async () => {
    expect(await page.$eval("h1", (el) => el.textContent)).toBe(title);
    return true;
  });
  await waitForHydration(page);

  const current = new URL(page.url());
  expect(current.pathname + current.hash).toBe(path);

  // The browser scrolled to the anchor, and hydration kept that position.
  await poll(async () => {
    const top = await page.$eval(
      "#details",
      (el) => el.getBoundingClientRect().top,
    );
    expect(Math.abs(top)).toBeLessThan(5);
    return true;
  });
}

testDevAndDeploy(
  "shows the error page when a navigation to a URL with a hash answers 500",
  async ({ page, url }) => {
    const historyLength = await openHashNavigation(page, url);

    await page.click("#to-hash-error");

    await expectPageAtDetails(page, {
      title: "Hash Error",
      path: "/hash-error#details",
    });
    expect(await page.evaluate(() => window.history.length)).toBe(
      historyLength + 1,
    );
  },
);

testDevAndDeploy(
  "follows the redirect when a navigation to a URL with a hash redirects",
  async ({ page, url }) => {
    const historyLength = await openHashNavigation(page, url);

    await page.click("#to-hash-redirect");

    await expectPageAtDetails(page, {
      title: "Hash Target",
      path: "/hash-target#details",
    });
    expect(await page.evaluate(() => window.history.length)).toBe(
      historyLength + 1,
    );
  },
);

testDevAndDeploy(
  "recovers when the request of a navigation to a URL with a hash fails",
  async ({ page, url }) => {
    const historyLength = await openHashNavigation(page, url);

    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (new URL(request.url()).searchParams.has("__rsc")) {
        request.abort();
      } else {
        request.continue();
      }
    });

    await page.click("#to-hash-target");

    await expectPageAtDetails(page, {
      title: "Hash Target",
      path: "/hash-target#details",
    });
    expect(await page.evaluate(() => window.history.length)).toBe(
      historyLength + 1,
    );
  },
);
