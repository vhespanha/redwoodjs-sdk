"use client";

import { redirectOffsite, redirectToAbout } from "@/app/actions/redirects";

export function ActionRedirect() {
  return (
    <div>
      <h1>Action Redirect</h1>
      <button
        id="action-redirect-same-origin"
        onClick={() => redirectToAbout()}
      >
        Redirect to About from a server function
      </button>
      <button id="action-redirect-offsite" onClick={() => redirectOffsite()}>
        Redirect offsite from a server function
      </button>
    </div>
  );
}
