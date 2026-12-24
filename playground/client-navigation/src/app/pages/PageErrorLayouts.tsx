import { Suspense } from "react";
import type { LayoutProps } from "rwsdk/router";

import { ErrorBoundary } from "./ErrorBoundary";

export async function ThrowingLayout(): Promise<React.ReactNode> {
  await new Promise((resolve) => setTimeout(resolve, 50));
  throw new Error("This layout always throws");
}

export function SuspenseLayout({ children }: { children?: React.ReactNode }) {
  return (
    <main>
      <h1 id="suspense-layout">Suspense layout</h1>
      <Suspense fallback={<p>Loading</p>}>{children}</Suspense>
    </main>
  );
}

async function ThrowingWidget({
  withoutError,
}: {
  withoutError?: boolean;
}): Promise<React.ReactNode> {
  await new Promise((resolve) => setTimeout(resolve, 50));
  if (withoutError) {
    throw undefined;
  }
  throw new Error("This widget always throws");
}

export function ThrowingWidgetLayout({ children, requestInfo }: LayoutProps) {
  const withoutError = requestInfo?.request.url.includes("throw-undefined");
  return (
    <main>
      <ErrorBoundary>
        <Suspense fallback={<p>Loading widget</p>}>
          <ThrowingWidget withoutError={withoutError} />
        </Suspense>
      </ErrorBoundary>
      <Suspense fallback={<p>Loading page</p>}>{children}</Suspense>
    </main>
  );
}
