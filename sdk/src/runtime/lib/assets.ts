const ASSETS_PREFIX = "/assets/";

/**
 * Serves a request for a built client asset (`/assets/...`) through the
 * `ASSETS` binding. Returns `undefined` when the request is not an asset
 * request, so the caller can carry on handling it.
 */
export const serveAssetRequest = (
  request: Request,
  env: { ASSETS?: Fetcher },
): Promise<Response> | undefined => {
  // context: Only the pathname decides whether this is an asset request: a
  // query string such as `?q=/assets/x` must still reach the app. Without an
  // ASSETS binding (e.g. self-hosted workerd behind a proxy that serves the
  // built files), the request falls through to the app, whose router answers
  // with its usual 404 when no route matches.
  const url = new URL(request.url);
  if (!url.pathname.startsWith(ASSETS_PREFIX) || !env.ASSETS) {
    return undefined;
  }

  url.pathname = url.pathname.slice(ASSETS_PREFIX.length);
  return env.ASSETS.fetch(new Request(url.toString(), request));
};
