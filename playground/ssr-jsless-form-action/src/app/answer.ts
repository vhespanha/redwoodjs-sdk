"use server";

import { redirect } from "rwsdk/worker";

import { recordAnswer } from "./answerState";

export async function answer(formData: FormData) {
  const text = formData.get("text");
  console.log("answer called", text);
  recordAnswer(typeof text === "string" ? text : "");
}

export async function answerWithLabel(label: string, formData: FormData) {
  recordAnswer(`${label}: ${formData.get("text")}`);
}

export async function answerWithState(previous: string, formData: FormData) {
  return `${previous}: ${formData.get("text")}`;
}

export async function answerAndRedirect(formData: FormData) {
  recordAnswer(`Redirected: ${formData.get("text")}`);
  redirect("/done");
}

export async function answerAndReturnRedirect(formData: FormData) {
  recordAnswer(`Returned redirect: ${formData.get("text")}`);
  // A 307 would make the browser POST the form to /done again.
  return new Response(null, { status: 307, headers: { location: "/done" } });
}
