"use client";

import { navigate } from "rwsdk/client";

export function HashNavigation() {
  return (
    <div>
      <h1>Hash Navigation</h1>
      <button
        id="to-hash-error"
        onClick={() => navigate("/hash-error#details")}
      >
        Go to a page that answers 500
      </button>
      <button
        id="to-hash-redirect"
        onClick={() => navigate("/hash-redirect#details")}
      >
        Go to a page that redirects
      </button>
      <button
        id="to-hash-target"
        onClick={() => navigate("/hash-target#details")}
      >
        Go to a page that renders
      </button>
    </div>
  );
}
