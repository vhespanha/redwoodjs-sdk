import type { RequestInfo } from "rwsdk/worker";

import { ErrorBoundary } from "./ErrorBoundary";

// The throws are conditional so that the bundler keeps the JSX below them. The
// router looks for JSX in the handler to recognise it as a page.
export async function ThrowingPage({ request }: RequestInfo) {
  if (request.method === "GET") {
    throw new Error("This page always throws");
  }
  return <div>This should never render</div>;
}

export async function SlowThrowingPage({ request }: RequestInfo) {
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (request.method === "GET") {
    throw new Error("This slow page always throws");
  }
  return <div>This should never render</div>;
}

export async function SlowPage({ request }: RequestInfo) {
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (new URL(request.url).searchParams.has("redirect")) {
    return Response.redirect(new URL("/about", request.url).href);
  }
  return <p id="slow-page">Slow page</p>;
}

function ThrowingChild(): React.ReactNode {
  throw new Error("This child always throws");
}

export function PageWithThrowingChild() {
  return (
    <main>
      <h1 id="page-with-child">Page with a child that throws</h1>
      <ErrorBoundary>
        <ThrowingChild />
      </ErrorBoundary>
    </main>
  );
}
