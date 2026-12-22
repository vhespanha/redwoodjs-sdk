import { describe, expect, it, vi } from "vitest";
import { serveAssetRequest } from "./assets";

const createAssets = () => {
  const fetch = vi.fn(
    async (_request: Request) => new Response("asset", { status: 200 }),
  );
  return { fetch, binding: { fetch } as unknown as Fetcher };
};

describe("serveAssetRequest", () => {
  it("serves /assets/ paths from the ASSETS binding", async () => {
    const assets = createAssets();
    const response = await serveAssetRequest(
      new Request("https://example.com/assets/index-abc123.js?v=1"),
      { ASSETS: assets.binding },
    );

    expect(await response?.text()).toBe("asset");
    expect(assets.fetch).toHaveBeenCalledTimes(1);
    expect(assets.fetch.mock.calls[0][0].url).toBe(
      "https://example.com/index-abc123.js?v=1",
    );
  });

  it("ignores requests that are not under /assets/", () => {
    const assets = createAssets();
    const result = serveAssetRequest(new Request("https://example.com/about"), {
      ASSETS: assets.binding,
    });

    expect(result).toBeUndefined();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("ignores /assets/ appearing only in the query string", () => {
    const assets = createAssets();
    const result = serveAssetRequest(
      new Request("https://example.com/search?q=/assets/x"),
      { ASSETS: assets.binding },
    );

    expect(result).toBeUndefined();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("ignores /assets/ appearing later in the path", () => {
    const assets = createAssets();
    const result = serveAssetRequest(
      new Request("https://example.com/docs/assets/guide"),
      { ASSETS: assets.binding },
    );

    expect(result).toBeUndefined();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("leaves /assets/ requests to the app when there is no ASSETS binding", () => {
    const result = serveAssetRequest(
      new Request("https://example.com/assets/index-abc123.js"),
      {},
    );

    expect(result).toBeUndefined();
  });
});
