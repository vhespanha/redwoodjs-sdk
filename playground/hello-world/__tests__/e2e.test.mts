import { poll, setupPlaygroundEnvironment, testDevAndDeploy } from "rwsdk/e2e";
import { expect } from "vitest";

setupPlaygroundEnvironment(import.meta.url);

testDevAndDeploy("renders Hello World", async ({ page, url }) => {
  await page.goto(url);

  const getPageContent = () => page.content();

  await poll(async () => {
    const content = await getPageContent();
    expect(content).toContain("Hello World");
    return true;
  });
});

testDevAndDeploy(
  "renders the page when the query string contains /assets/",
  async ({ page, url }) => {
    const response = await page.goto(new URL("/?q=/assets/x", url).toString());

    expect(response?.status()).toBe(200);

    await poll(async () => {
      const content = await page.content();
      expect(content).toContain("Hello World");
      return true;
    });
  },
);
