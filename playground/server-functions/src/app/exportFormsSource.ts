"use server";

import { serverQuery } from "rwsdk/worker";

const getDefault = serverQuery(async () => "default query");

export const postOriginal = serverQuery(async () => "renamed POST re-export", {
  method: "POST",
});

export const getImported = serverQuery(async () => "imported query");

export async function saveImported() {
  return "imported action";
}

export default getDefault;
