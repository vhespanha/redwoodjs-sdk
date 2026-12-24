import { except, layout, prefix, render, route } from "rwsdk/router";
import { defineApp } from "rwsdk/worker";

import { Document } from "@/app/Document";
import { About } from "@/app/pages/About";
import { Home } from "@/app/pages/Home";
import { List } from "@/app/pages/List";
import {
  SuspenseLayout,
  ThrowingLayout,
  ThrowingWidgetLayout,
} from "@/app/pages/PageErrorLayouts";
import { PageErrorLinks } from "@/app/pages/PageErrorLinks";
import { SuspensePageOne } from "@/app/pages/SuspensePageOne";
import { SuspensePageTwo } from "@/app/pages/SuspensePageTwo";
import {
  PageWithThrowingChild,
  SlowPage,
  SlowThrowingPage,
  ThrowingPage,
} from "@/app/pages/ThrowingPage";

export type AppContext = {};

export default defineApp([
  // setCommonHeaders(),
  ({ ctx }) => {
    // setup ctx here
    ctx;
  },
  render(Document, [
    route("/", Home),
    route("/about", About),
    route("/list", List),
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
    route("/page-error-links", PageErrorLinks),
    route("/unhandled-page-error", [
      ({ cf }) => {
        // While background work is pending, the runtime cannot tell that a
        // request is stuck, so a hang lasts as long as this timer.
        cf.waitUntil(new Promise((resolve) => setTimeout(resolve, 15_000)));
      },
      ThrowingPage,
    ]),
    prefix("/page-errors", [
      except((error) => (
        <main>
          <h1 id="except-page">Something went wrong</h1>
          <p>{error instanceof Error ? error.message : String(error)}</p>
        </main>
      )),
      route("/page", ThrowingPage),
      route("/child", PageWithThrowingChild),
      layout(ThrowingLayout, [route("/layout", About)]),
      layout(SuspenseLayout, [route("/suspense", SlowThrowingPage)]),
      layout(ThrowingWidgetLayout, [route("/widget", SlowPage)]),
    ]),
  ]),
]);
