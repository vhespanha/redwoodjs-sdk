import { describe, expect, it, vi } from "vitest";
import { settlePageRouteAtStreamEnd } from "./settlePageRouteAtStreamEnd";

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

function countingStream(chunks: number) {
  const state = { pulls: 0, cancelled: false };
  const stream = new ReadableStream<number>(
    {
      async pull(controller) {
        await nextTask();
        controller.enqueue(state.pulls++);
        if (state.pulls === chunks) {
          controller.close();
        }
      },
      cancel() {
        state.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, state };
}

async function readAll(stream: ReadableStream<number>) {
  const values: number[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return values;
    values.push(value);
  }
}

describe("settlePageRouteAtStreamEnd", () => {
  it("settles at the end of a stream that nobody reads, and keeps its content", async () => {
    const pageRoute = Promise.withResolvers<void>();
    const { stream } = countingStream(3);
    const result = settlePageRouteAtStreamEnd(
      stream,
      pageRoute,
      pageRoute.resolve,
    );

    await pageRoute.promise;
    expect(await readAll(result)).toEqual([0, 1, 2]);
  });

  it("settles when the stream fails", async () => {
    const pageRoute = Promise.withResolvers<void>();
    const result = settlePageRouteAtStreamEnd(
      new ReadableStream({
        pull() {
          throw new Error("broken stream");
        },
      }),
      pageRoute,
      pageRoute.resolve,
    );

    await pageRoute.promise;
    await expect(readAll(result)).rejects.toThrow("broken stream");
  });

  it("stops reading ahead once the page settles", async () => {
    const pageRoute = Promise.withResolvers<void>();
    const { stream, state } = countingStream(50);
    const result = settlePageRouteAtStreamEnd(stream, pageRoute, vi.fn());

    pageRoute.resolve();
    for (let i = 0; i < 20; i++) await nextTask();
    expect(state.pulls).toBeLessThan(5);

    expect(await readAll(result)).toHaveLength(50);
  });

  it("cancels the render when the reader goes away after the page settled", async () => {
    const pageRoute = Promise.withResolvers<void>();
    const { stream, state } = countingStream(50);
    const result = settlePageRouteAtStreamEnd(stream, pageRoute, vi.fn());

    pageRoute.resolve();
    await nextTask();
    await result.cancel();
    expect(state.cancelled).toBe(true);
  });
});
