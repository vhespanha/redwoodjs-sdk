import type { RequestInfo } from "rwsdk/worker";

export function Done({ request }: RequestInfo) {
  return (
    <main>
      <h1>Done</h1>
      <p id="done-result">{new URL(request.url).searchParams.get("answer")}</p>
    </main>
  );
}
