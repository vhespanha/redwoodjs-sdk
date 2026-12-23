import { route } from "rwsdk/router";
import type { RequestInfo } from "rwsdk/worker";

const setSessionCookies = ({ response }: RequestInfo) => {
  response.headers.append("Set-Cookie", "session=new; Path=/");
  response.headers.append("Set-Cookie", "legacy=; Path=/; Max-Age=0");
  response.headers.set("X-Source", "request-info");
};

export const cookieRoutes = [
  route("/cookies/redirect", [
    setSessionCookies,
    ({ request }) => Response.redirect(new URL("/", request.url).href, 302),
  ]),
  route("/cookies/own", [
    setSessionCookies,
    () =>
      new Response("ok", {
        headers: [
          ["Set-Cookie", "session=own; Path=/"],
          ["Set-Cookie", "theme=dark; Path=/"],
          ["X-Source", "response"],
        ],
      }),
  ]),
  route("/cookies/forwarded", [
    setSessionCookies,
    ({ response }) => new Response("ok", { headers: response.headers }),
  ]),
  route("/cookies/page", [setSessionCookies, () => <h1>Cookies</h1>]),
];
