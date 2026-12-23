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

// The answer travels in the URL: /done loads in its own request, which may not
// reach the Worker instance that ran the server function.
function donePath(answer: string) {
  return `/done?${new URLSearchParams({ answer })}`;
}

export async function answerAndRedirect(formData: FormData) {
  redirect(donePath(`Redirected: ${formData.get("text")}`));
}

// React types a form action's result as void, so a returned Response needs `any`.
export async function answerAndReturnRedirect(
  formData: FormData,
): Promise<any> {
  const location = donePath(`Returned redirect: ${formData.get("text")}`);
  // A 307 would make the browser POST the form to /done again.
  return new Response(null, { status: 307, headers: { location } });
}
