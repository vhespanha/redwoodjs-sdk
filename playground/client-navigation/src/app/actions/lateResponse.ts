"use server";

import { requestInfo } from "rwsdk/worker";

export async function save() {
  // The page re-rendered in this response reads `ctx.saved`, so the tests can
  // tell the re-render apart from the original page.
  requestInfo.ctx.saved = true;
  return "save result";
}

export async function saveAndRedirect() {
  return new Response(null, {
    status: 302,
    headers: { Location: "/list?v=b" },
  });
}

export async function saveForbidden() {
  return new Response("Forbidden", { status: 403 });
}
