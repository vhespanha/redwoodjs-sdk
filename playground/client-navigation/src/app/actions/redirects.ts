"use server";

import { requestInfo } from "rwsdk/worker";

export async function redirectToAbout() {
  const url = new URL("/about", requestInfo.request.url);
  return Response.redirect(url.href, 302);
}

export async function redirectOffsite() {
  return Response.redirect("https://offsite.example/landing", 302);
}

export async function redirectToDownload() {
  const url = new URL("/report.csv", requestInfo.request.url);
  return Response.redirect(url.href, 302);
}

export async function redirectToJson() {
  const url = new URL("/api/status", requestInfo.request.url);
  return Response.redirect(url.href, 302);
}

export async function redirectToScript() {
  return new Response(null, {
    status: 302,
    headers: { Location: "javascript:void(window.__scriptRan = true)" },
  });
}
