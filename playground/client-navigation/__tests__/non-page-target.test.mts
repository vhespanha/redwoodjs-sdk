import {
  poll,
  setupPlaygroundEnvironment,
  testDevAndDeploy,
  waitForHydration,
} from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

// Links and server function redirects can point to a route that does not
// render a page, such as a file or an API route. The browser has to load
// those itself. A download leaves the current page open, so that page must
// stay on screen, keep its URL, and keep working.

type Page = Parameters<typeof waitForHydration>[0];

async function openPage(page: Page, url: string) {
  const requests: { path: string; type: string; prefetch: boolean }[] = [];
  const errors: string[] = [];

  page.on("response", (response) => {
    const request = response.request();
    requests.push({
      path: new URL(request.url()).pathname,
      type: request.resourceType(),
      prefetch: request.headers()["x-prefetch"] === "true",
    });
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (/client navigation failed|Uncaught error/.test(message.text())) {
      errors.push(message.text());
    }
  });

  await page.goto(url);
  await waitForHydration(page);
  await page.evaluate(() => {
    (window as any).__marker = true;
  });

  return { requests, errors };
}

const readMarker = (page: Page) =>
  page.evaluate(() => (window as any).__marker ?? null);

async function expectDownloadKeepsPage(
  page: Page,
  { requests, errors }: Awaited<ReturnType<typeof openPage>>,
  expected: { path: string; heading: string },
) {
  await poll(async () => {
    expect(
      requests.filter((r) => r.path === "/report.csv" && r.type === "document"),
    ).toHaveLength(1);
    return true;
  });

  expect(await page.$eval("h1", (el) => el.textContent)).toBe(expected.heading);
  expect(new URL(page.url()).pathname).toBe(expected.path);
  expect(await readMarker(page)).toBe(true);
  expect(errors).toEqual([]);
}

async function expectAboutOnSameDocument(page: Page) {
  await poll(async () => {
    expect(await page.content()).toContain("About Page");
    return true;
  });
  expect(new URL(page.url()).pathname).toBe("/about");
  expect(await readMarker(page)).toBe(true);
}

async function expectJsonThenBack(
  page: Page,
  { errors }: Awaited<ReturnType<typeof openPage>>,
  previousPath: string,
) {
  await poll(async () => {
    expect(await page.$eval("body", (el) => el.textContent)).toContain(
      '{"status":"ok"}',
    );
    return true;
  });
  expect(new URL(page.url()).pathname).toBe("/api/status");
  expect(errors).toEqual([]);

  // The JSON route took a single history entry.
  await page.goBack();
  expect(new URL(page.url()).pathname).toBe(previousPath);
}

testDevAndDeploy(
  "server function redirect to a download keeps the page",
  async ({ page, url }) => {
    const seen = await openPage(page, `${url}/action-redirect`);

    await page.click("#action-redirect-download");
    await expectDownloadKeepsPage(page, seen, {
      path: "/action-redirect",
      heading: "Action Redirect",
    });

    await page.click("#action-redirect-same-origin");
    await expectAboutOnSameDocument(page);
  },
);

testDevAndDeploy(
  "server function redirect to a JSON route loads it",
  async ({ page, url }) => {
    const seen = await openPage(page, `${url}/action-redirect`);

    await page.click("#action-redirect-json");
    await expectJsonThenBack(page, seen, "/action-redirect");
  },
);

testDevAndDeploy(
  "link to a prefetched download keeps the page",
  async ({ page, url }) => {
    const seen = await openPage(page, `${url}/non-page-links`);
    const fetches = () =>
      seen.requests.filter(
        (r) => r.path === "/report.csv" && r.type !== "document",
      );
    await poll(async () => {
      expect(fetches()).toHaveLength(1);
      return true;
    });

    await page.click("#link-download");
    await expectDownloadKeepsPage(page, seen, {
      path: "/non-page-links",
      heading: "Non-page Links",
    });
    // The navigation was answered by the prefetched response.
    expect(fetches()).toEqual([expect.objectContaining({ prefetch: true })]);

    await page.click("#link-about");
    await expectAboutOnSameDocument(page);
  },
);

testDevAndDeploy("link to a JSON route loads it", async ({ page, url }) => {
  const seen = await openPage(page, `${url}/non-page-links`);

  await page.click("#link-json");
  await expectJsonThenBack(page, seen, "/non-page-links");
});

testDevAndDeploy(
  "server function redirect to a javascript: URL is not followed",
  async ({ page, url }) => {
    await openPage(page, `${url}/action-redirect`);
    const messages: string[] = [];
    page.on("console", (message) => messages.push(message.text()));

    await page.click("#action-redirect-unsafe");

    await poll(async () => {
      expect(messages.join("\n")).toContain("unsafe redirect");
      return true;
    });
    expect(await page.evaluate(() => (window as any).__scriptRan ?? null)).toBe(
      null,
    );
    expect(new URL(page.url()).pathname).toBe("/action-redirect");
  },
);
