import { render, route } from "rwsdk/router";
import { defineApp } from "rwsdk/worker";

import { Document } from "@/app/Document";
import { setCommonHeaders } from "@/app/headers";
import { Home } from "@/app/pages/Home";

export type AppContext = {};

export default defineApp([
  render(Document, [route("/", Home)], { rscPayload: false }),
  // The starter's security headers, to check that a no-JS form still reaches
  // the server function under them.
  render(Document, [route("/common-headers", [setCommonHeaders(), Home])], {
    rscPayload: false,
  }),
  render(Document, [route("/interactive", Home)]),
]);
