import {
  poll,
  setupPlaygroundEnvironment,
  testDevAndDeploy,
  waitForHydration,
} from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

// A server function that returns a redirect should keep the document alive
// when the target is on the same origin: the client navigates to it, so
// client state survives. A marker set on `window` before the click is lost on
// a full page load and kept on a client navigation.

testDevAndDeploy(
  "same-origin redirect from a server function navigates on the client",
  async ({ page, url }) => {
    await page.goto(`${url}/action-redirect`);
    await waitForHydration(page);

    await page.evaluate(() => {
      (window as any).__actionRedirectMarker = true;
    });

    await page.click("#action-redirect-same-origin");

    await poll(async () => {
      const content = await page.content();
      expect(content).toContain("About Page");
      return true;
    });

    expect(new URL(page.url()).pathname).toBe("/about");
    const marker = await page.evaluate(
      () => (window as any).__actionRedirectMarker ?? null,
    );
    expect(marker).toBe(true);
  },
);

testDevAndDeploy(
  "cross-origin redirect from a server function does a full page load",
  async ({ browser, url }) => {
    const context = await browser.createBrowserContext();
    try {
      const page = await context.newPage();
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        if (request.url().startsWith("https://offsite.example/")) {
          void request.respond({
            status: 200,
            contentType: "text/html",
            body: "<h1>Offsite Landing</h1>",
          });
          return;
        }
        void request.continue();
      });

      await page.goto(`${url}/action-redirect`);
      await waitForHydration(page);

      await page.click("#action-redirect-offsite");

      await poll(async () => {
        expect(page.url()).toBe("https://offsite.example/landing");
        const content = await page.content();
        expect(content).toContain("Offsite Landing");
        return true;
      });
    } finally {
      await context.close();
    }
  },
);
