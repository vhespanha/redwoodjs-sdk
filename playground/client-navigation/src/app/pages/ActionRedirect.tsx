"use client";

import {
  redirectOffsite,
  redirectToAbout,
  redirectToDownload,
  redirectToJson,
  redirectToScript,
} from "@/app/actions/redirects";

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
      <button
        id="action-redirect-download"
        onClick={() => redirectToDownload()}
      >
        Redirect to a download from a server function
      </button>
      <button id="action-redirect-json" onClick={() => redirectToJson()}>
        Redirect to a JSON route from a server function
      </button>
      <button id="action-redirect-unsafe" onClick={() => redirectToScript()}>
        Redirect to a javascript: URL from a server function
      </button>
    </div>
  );
}
