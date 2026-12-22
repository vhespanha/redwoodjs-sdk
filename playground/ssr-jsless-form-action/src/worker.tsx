import { render, route } from "rwsdk/router";
import { defineApp } from "rwsdk/worker";

import { Document } from "@/app/Document";
import { Done } from "@/app/pages/Done";
import { Home } from "@/app/pages/Home";

export type AppContext = {};

export default defineApp([
  render(Document, [route("/", Home), route("/done", Done)], {
    rscPayload: false,
  }),
  render(Document, [route("/interactive", Home)]),
]);
