"use client";

import { save, saveAndRedirect, saveForbidden } from "../actions/lateResponse";

// The result is recorded on `window` because this component is unmounted by
// the time a late response settles the call.
async function recordOutcome(call: () => Promise<unknown>) {
  try {
    window.__serverFunctionOutcome = `resolved: ${String(await call())}`;
  } catch (error) {
    window.__serverFunctionOutcome = `rejected: ${(error as Error).message}`;
  }
}

export function LateResponseButtons() {
  return (
    <p>
      <button id="save" onClick={() => recordOutcome(save)}>
        Save
      </button>
      <button
        id="save-and-redirect"
        onClick={() => recordOutcome(saveAndRedirect)}
      >
        Save and redirect
      </button>
      <button id="save-forbidden" onClick={() => recordOutcome(saveForbidden)}>
        Save without permission
      </button>
    </p>
  );
}
