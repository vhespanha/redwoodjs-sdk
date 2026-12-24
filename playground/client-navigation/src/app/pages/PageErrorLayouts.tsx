import { Suspense } from "react";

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

async function ThrowingWidget(): Promise<React.ReactNode> {
  await new Promise((resolve) => setTimeout(resolve, 50));
  throw new Error("This widget always throws");
}

export function ThrowingWidgetLayout({
  children,
}: {
  children?: React.ReactNode;
}) {
  return (
    <main>
      <ErrorBoundary>
        <Suspense fallback={<p>Loading widget</p>}>
          <ThrowingWidget />
        </Suspense>
      </ErrorBoundary>
      <Suspense fallback={<p>Loading page</p>}>{children}</Suspense>
    </main>
  );
}
