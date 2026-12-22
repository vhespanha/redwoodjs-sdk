import type { RequestInfo } from "rwsdk/worker";
import { LateResponseButtons } from "./LateResponseButtons";

export function LateResponse({ ctx }: RequestInfo) {
  return (
    <div>
      <h1>Late Response Page</h1>
      <p id="save-status">{ctx.saved ? "Saved" : "Not saved"}</p>
      <LateResponseButtons />
      <a href="/about" id="late-response-about-link">
        Go to About Page
      </a>
      <br />
      <a href="/" id="late-response-home-link">
        Go to Home Page
      </a>
    </div>
  );
}
