const REDIRECT_SIGNAL = Symbol.for("rwsdk.redirect");

/**
 * Ends a server function with a redirect to `location`.
 *
 * `redirect()` throws, so code after it does not run. RedwoodSDK handles the
 * redirect for both kinds of form submission:
 *
 * - **Without JavaScript** (a native `<form action={fn}>` document POST): the
 *   browser gets a `303 See Other` redirect to `location`, and loads it with a
 *   `GET`.
 * - **With JavaScript** (a client call to the server function): the client
 *   navigates to `location`. Intercept this with `onActionResponse` in
 *   `initClient()`. The redirect arrives with a re-render of the current page,
 *   so it is lost if that page returns a `Response` after the function runs.
 *
 * Headers set on `requestInfo.response` (e.g. `Set-Cookie`) are kept.
 *
 * Because it throws, call it outside `try`/`catch`: a `catch` block around it
 * swallows the redirect.
 *
 * Use it only in server functions, and in code they call. In a page, route
 * handler or middleware it is not handled as a redirect: `except` handlers
 * receive it as an error. Return a redirect `Response` there instead.
 *
 * @example
 * ```ts
 * "use server";
 * import { redirect } from "rwsdk/worker";
 *
 * export async function createTodo(formData: FormData) {
 *   await db.todo.create({ data: { title: formData.get("title") } });
 *   redirect("/todos");
 * }
 * ```
 */
export function redirect(location: string): never {
  const response = new Response(null, { status: 303, headers: { location } });
  Object.defineProperty(response, REDIRECT_SIGNAL, { value: true });
  throw response;
}

/**
 * @internal Whether a thrown value came from `redirect()`. Other thrown
 * Responses keep their existing handling.
 */
export function isRedirectSignal(value: unknown): value is Response {
  return (
    value instanceof Response &&
    (value as unknown as Record<symbol, unknown>)[REDIRECT_SIGNAL] === true
  );
}

/**
 * @internal Whether a server function's result is a redirect: a `Response`
 * with a 3xx status and a `Location` header.
 */
export function isRedirectResponse(value: unknown): value is Response {
  return (
    value instanceof Response &&
    value.status >= 300 &&
    value.status < 400 &&
    value.headers.has("location")
  );
}
