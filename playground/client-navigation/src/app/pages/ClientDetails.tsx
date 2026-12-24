"use client";

import { use } from "react";

const details = new Map<string, Promise<string>>();

function loadDetails(message: string) {
  let promise = details.get(message);
  if (!promise) {
    promise = new Promise((resolve) => setTimeout(resolve, 500, message));
    details.set(message, promise);
  }
  return promise;
}

// Suspends in the browser each time the server sends a new message.
export function ClientDetails({ message }: { message: string }) {
  return <p id="client-details">{use(loadDetails(message))}</p>;
}
