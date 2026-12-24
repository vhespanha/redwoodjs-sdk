/**
 * Settles `pageRouteResolved` when the RSC stream ends and the page never ran.
 *
 * Only the page settles `pageRouteResolved`. A layout can keep the page from
 * running, for example by not rendering `children`. Until the stream ends, the
 * page may still run, so the end is the first point at which we know it won't.
 *
 * The stream is read from here because, on a client navigation, nothing else
 * reads it before the wait is over. Reading stops as soon as the page settles,
 * so it does not run ahead of a slow client.
 */
export const settlePageRouteAtStreamEnd = (
  stream: ReadableStream,
  pageRouteResolved: PromiseWithResolvers<void>,
  settle: () => void,
): ReadableStream => {
  const [result, probe] = stream.tee();
  const reader = probe.getReader();

  // This ends the pending read below. The returned promise settles only once
  // the other branch is cancelled too, so it is not awaited.
  const stopReading = () => {
    reader.cancel().catch(() => {});
  };
  pageRouteResolved.promise.then(stopReading, stopReading);

  const readToEnd = async () => {
    try {
      while (!(await reader.read()).done) {}
    } catch {
      // Whoever reads the other branch gets the same error.
    }
    settle();
  };
  void readToEnd();

  return result;
};
