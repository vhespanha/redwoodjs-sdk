"use server";

import { requestInfo } from "rwsdk/worker";

export async function redirectToAbout() {
  const url = new URL("/about", requestInfo.request.url);
  return Response.redirect(url.href, 302);
}

export async function redirectOffsite() {
  return Response.redirect("https://offsite.example/landing", 302);
}
