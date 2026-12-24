export async function ThrowingPage() {
  throw new Error("This page always throws");
  return <div>This should never render</div>;
}

export async function SlowThrowingPage() {
  await new Promise((resolve) => setTimeout(resolve, 300));
  throw new Error("This slow page always throws");
  return <div>This should never render</div>;
}
