import {
  poll,
  setupPlaygroundEnvironment,
  testDevAndDeploy,
  waitForHydration,
} from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

// The skipped routes keep background work pending for 15 seconds, so a request
// that hangs cannot answer within this time.
const PROMPTLY = 10_000;

testDevAndDeploy(
  "document load shows a layout that does not render the page",
  async ({ url }) => {
    const response = await fetch(new URL("/skipped-page/login", url), {
      signal: AbortSignal.timeout(PROMPTLY),
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Please log in");
    expect(html).not.toContain("The page");
  },
);

testDevAndDeploy(
  "client navigation shows a layout that does not render the page",
  async ({ page, url }) => {
    await page.goto(new URL("/skipped-page/links", url).href);
    await waitForHydration(page);
    await page.evaluate(() => {
      (window as any).__sameDocument = true;
    });

    await page.click("#login-link");

    await page.waitForSelector("#login", { timeout: PROMPTLY });
    expect(await page.evaluate(() => (window as any).__sameDocument)).toBe(
      true,
    );
  },
);

testDevAndDeploy(
  "client navigation reaches the except page when a component around the page throws",
  async ({ page, url }) => {
    await page.goto(new URL("/skipped-page/links", url).href);
    await waitForHydration(page);

    const rscStatuses: number[] = [];
    page.on("response", (response) => {
      const responseUrl = new URL(response.url());
      if (
        responseUrl.pathname.startsWith("/skipped-page/gate") &&
        responseUrl.searchParams.has("__rsc")
      ) {
        rscStatuses.push(response.status());
      }
    });

    await page.click("#gate-link");

    // The failed navigation makes the client load the document instead.
    await poll(
      async () => {
        expect(rscStatuses).toEqual([500]);
        return true;
      },
      { timeout: PROMPTLY },
    );
    await page.waitForSelector("#skipped-page-error", { timeout: PROMPTLY });
    expect(await page.content()).toContain("This gate always throws");
  },
);

testDevAndDeploy(
  "a slow page inside a layout still decides the response",
  async ({ url }) => {
    for (const query of ["?redirect", "?redirect&__rsc"]) {
      const response = await fetch(new URL(`/skipped-page/slow${query}`, url), {
        redirect: "manual",
      });
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(
        new URL("/about", url).href,
      );
    }

    const response = await fetch(new URL("/skipped-page/slow", url));
    expect(response.status).toBe(404);
    expect(response.headers.get("x-slow-page")).toBe("yes");
    expect(await response.text()).toContain("Slow page");
  },
);

testDevAndDeploy(
  "an action keeps its result when a component around the page throws in the re-render",
  async ({ page, url }) => {
    await page.goto(new URL("/skipped-page/action", url).href);
    await waitForHydration(page);

    const answered = page.waitForResponse(
      (response) => response.url().includes("__rsc_action_id"),
      { timeout: PROMPTLY },
    );
    await page.click("#save");

    const response = await answered;
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("saved-by-the-action");
  },
);
