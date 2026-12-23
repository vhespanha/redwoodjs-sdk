import { render, route } from "rwsdk/router";
import { defineApp } from "rwsdk/worker";

import { Document } from "@/app/Document";
import { About } from "@/app/pages/About";
import { ActionRedirect } from "@/app/pages/ActionRedirect";
import { Home } from "@/app/pages/Home";
import { List } from "@/app/pages/List";
import { NonPageLinks } from "@/app/pages/NonPageLinks";
import { SuspensePageOne } from "@/app/pages/SuspensePageOne";
import { SuspensePageTwo } from "@/app/pages/SuspensePageTwo";

export type AppContext = {};

export default defineApp([
  // setCommonHeaders(),
  ({ ctx }) => {
    // setup ctx here
    ctx;
  },
  route(
    "/report.csv",
    () =>
      new Response("id,total\n1,42\n", {
        headers: {
          "content-type": "text/csv",
          "content-disposition": 'attachment; filename="report.csv"',
        },
      }),
  ),
  route("/api/status", () => Response.json({ status: "ok" })),
  render(Document, [
    route("/", Home),
    route("/about", About),
    route("/action-redirect", ActionRedirect),
    route("/list", List),
    route("/non-page-links", NonPageLinks),
    route("/orders", ({ request }) => {
      const nextUrl = new URL(request.url);
      const page = Number(nextUrl.searchParams.get("page") ?? "1");
      nextUrl.searchParams.set("page", String(page + 1));

      return (
        <main>
          <h1>Orders</h1>
          <p id="orders-page">Page {page}</p>
          <a id="next-orders-page" href={nextUrl.pathname + nextUrl.search}>
            Next page
          </a>
        </main>
      );
    }),
    route("/suspense-one", SuspensePageOne),
    route("/suspense-two", SuspensePageTwo),
  ]),
]);
