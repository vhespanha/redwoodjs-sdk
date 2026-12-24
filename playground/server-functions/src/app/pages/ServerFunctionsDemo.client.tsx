"use client";

import { useState } from "react";
import defaultAction, {
  getGreeting,
  getGreetingWithInterruptors,
  getGreetingWithRedirect,
  getGreetingWithErrorResponse,
  getGreetingWithPost,
  updateName,
  updateNameWithInterruptors,
  updateNameWithRedirect,
  updateNameWithErrorResponse,
} from "../actions";
import listedDefaultAction, { getListed, postRenamed } from "../exportList";
import reExportedDefaultQuery, {
  getImported,
  postReExported,
  saveImported,
} from "../exportForms";
import defaultQuery from "../exportFormsSource";

export function ServerFunctionsDemo({ save }: { save: () => Promise<string> }) {
  const [result, setResult] = useState<string>("");

  const run = async (fn: () => Promise<any>) => {
    try {
      setResult("Running...");
      const res = await fn();
      console.log("[demo] Result:", res);
      setResult(JSON.stringify(res));
    } catch (e: any) {
      console.error("[demo] Error caught:", e);
      let message = "Unknown Error";
      if (e instanceof Error) {
        message = e.message;
      } else if (typeof e === "string") {
        message = e;
      } else {
        try {
          message = JSON.stringify(e);
        } catch {
          message = String(e);
        }
      }
      setResult(`Caught Error: ${message}`);
    }
  };

  return (
    <div style={{ padding: "20px", border: "1px solid #ccc", marginTop: "20px" }}>
      <h2>Server Functions Demo</h2>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
        <section>
          <h3>Queries</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <button id="query-greeting" onClick={() => run(() => getGreeting("World"))}>
              getGreeting (GET)
            </button>
            <button id="query-greeting-interruptors" onClick={() => run(() => getGreetingWithInterruptors("World"))}>
              getGreeting (Interruptors)
            </button>
            <button id="query-greeting-redirect" onClick={() => run(() => getGreetingWithRedirect())}>
              getGreeting (Redirect)
            </button>
            <button id="query-greeting-error" onClick={() => run(() => getGreetingWithErrorResponse())}>
              getGreeting (Error Response)
            </button>
            <button id="query-greeting-post" onClick={() => run(() => getGreetingWithPost("World"))}>
              getGreeting (POST)
            </button>
            <button id="query-listed" onClick={() => run(() => getListed())}>
              getListed (export list, GET)
            </button>
            <button id="query-listed-renamed" onClick={() => run(() => postRenamed())}>
              postRenamed (export list, POST)
            </button>
            <button id="query-default" onClick={() => run(() => defaultQuery())}>
              Default Query (declared first)
            </button>
            <button id="query-default-re-exported" onClick={() => run(() => reExportedDefaultQuery())}>
              Default Query (re-exported)
            </button>
            <button id="query-re-exported-renamed" onClick={() => run(() => postReExported())}>
              postReExported (renamed re-export, POST)
            </button>
            <button id="query-imported" onClick={() => run(() => getImported())}>
              getImported (imported, then exported)
            </button>
          </div>
        </section>

        <section>
          <h3>Actions</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <button id="action-save" onClick={() => run(save)}>
              Save
            </button>
            <button id="action-update-name" onClick={() => run(() => updateName("Agent"))}>
              updateName
            </button>
            <button id="action-update-name-interruptors" onClick={() => run(() => updateNameWithInterruptors("Agent"))}>
              updateName (Interruptors)
            </button>
            <button id="action-update-name-redirect" onClick={() => run(() => updateNameWithRedirect())}>
              updateName (Redirect)
            </button>
            <button id="action-update-name-error" onClick={() => run(() => updateNameWithErrorResponse())}>
              updateName (Error Response)
            </button>
            <button id="action-default" onClick={() => run(() => defaultAction())}>
              Default Action
            </button>
            <button id="action-listed-default" onClick={() => run(() => listedDefaultAction())}>
              Default Action (export list)
            </button>
            <button id="action-imported" onClick={() => run(() => saveImported())}>
              saveImported (imported, then exported)
            </button>
          </div>
        </section>
      </div>

      <div style={{ marginTop: "20px", padding: "10px", backgroundColor: "#f9f9f9" }}>
        <strong>Result:</strong> <span id="server-function-result">{result}</span>
      </div>
    </div>
  );
}
