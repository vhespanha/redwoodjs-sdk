"use server";

import { serverAction, serverQuery } from "rwsdk/worker";

const getListed = serverQuery(async () => "listed query");

const postListed = serverQuery(async () => "renamed POST query", {
  method: "POST",
});

const saveListed = serverAction(async () => "listed default action");

export {
  getListed,
  postListed as postRenamed,
  saveListed as default,
};
