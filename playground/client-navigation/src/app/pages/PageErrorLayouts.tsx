import { Suspense } from "react";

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
