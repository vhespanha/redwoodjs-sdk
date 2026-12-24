import {
  poll,
  setupPlaygroundEnvironment,
  testDevAndDeploy,
  waitForHydration,
} from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

for (const [linkId, path, message] of [
  ["page-throws", "/page-errors/page", "This page always throws"],
  ["layout-throws", "/page-errors/layout", "This layout always throws"],
]) {
  testDevAndDeploy(
    `client navigation shows the except page (${linkId})`,
    async ({ page, url }) => {
      await page.goto(new URL("/page-error-links", url).href);
      await waitForHydration(page);
      await page.evaluate(() => {
        (window as any).__sameDocument = true;
      });

      await page.click(`#${linkId}`);

      await page.waitForSelector("#except-page", { timeout: 10_000 });
      expect(await page.content()).toContain(message);
      expect(new URL(page.url()).pathname).toBe(path);
      // The error page arrived in the navigation response, without a reload.
      expect(await page.evaluate(() => (window as any).__sameDocument)).toBe(
        true,
      );
    },
  );

  testDevAndDeploy(
    `document load shows the except page (${linkId})`,
    async ({ page, url }) => {
      await page.goto(new URL(path, url).href);
      expect(await page.content()).toContain(message);
      expect(await page.$("#except-page")).not.toBeNull();
    },
  );
}

testDevAndDeploy(
  "client navigation to a page error without an except handler fails promptly",
  async ({ page, url }) => {
    await page.goto(new URL("/page-error-links", url).href);
    await waitForHydration(page);

    const statuses: { isRsc: boolean; status: number }[] = [];
    page.on("response", (response) => {
      const responseUrl = new URL(response.url());
      if (responseUrl.pathname.startsWith("/unhandled-page-error")) {
        statuses.push({
          isRsc: responseUrl.searchParams.has("__rsc"),
          status: response.status(),
        });
      }
    });

    await page.click("#unhandled");

    // The route keeps background work pending for 15 seconds, so a request that
    // hangs cannot answer within this timeout. The client recovers from the
    // failed navigation with a document load, which reports the same error.
    await poll(
      async () => {
        expect(statuses).toEqual([
          { isRsc: true, status: 500 },
          { isRsc: false, status: 500 },
        ]);
        return true;
      },
      { timeout: 10_000 },
    );
  },
);

testDevAndDeploy(
  "document load answers when the page throws inside a layout's Suspense boundary",
  async ({ url }) => {
    const response = await fetch(new URL("/page-errors/suspense", url));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("suspense-layout");
  },
);

for (const [linkId, pageSelector] of [
  ["widget-throws", "#slow-page"],
  ["child-throws", "#page-with-child"],
]) {
  testDevAndDeploy(
    `client navigation leaves another component's error to its error boundary (${linkId})`,
    async ({ page, url }) => {
      await page.goto(new URL("/page-error-links", url).href);
      await waitForHydration(page);

      await page.click(`#${linkId}`);

      await page.waitForSelector(pageSelector, { timeout: 10_000 });
      await page.waitForSelector("#widget-error", { timeout: 10_000 });
      expect(await page.$("#except-page")).toBeNull();
    },
  );
}

testDevAndDeploy(
  "a page's redirect wins over an earlier error in another component",
  async ({ url }) => {
    for (const query of [
      "?redirect",
      "?redirect&__rsc",
      "?redirect&throw-undefined",
      "?redirect&throw-undefined&__rsc",
    ]) {
      const response = await fetch(
        new URL(`/page-errors/widget${query}`, url),
        { redirect: "manual" },
      );
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(
        new URL("/about", url).href,
      );
    }
  },
);
