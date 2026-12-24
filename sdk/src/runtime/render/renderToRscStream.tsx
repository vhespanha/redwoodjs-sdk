import { renderToReadableStream as baseRenderToRscStream } from "react-server-dom-webpack/server.edge";
import { createClientManifest } from "./createClientManifest.js";
import { settlePageRouteAtStreamEnd } from "./settlePageRouteAtStreamEnd.js";
import type { RwContext } from "../lib/types.js";

export const renderToRscStream = ({
  pageRouteResolved,
  rejectOnError = false,
  input,
  onError,
}: {
  /** Settled when the render ends, in case the page never runs. */
  pageRouteResolved?: RwContext["pageRouteResolved"];
  /** If the page never ran, reject with the first render error, if any. */
  rejectOnError?: boolean;
  input: {
    node: React.ReactNode;
    actionResult: unknown;
    formState?: RwContext["formState"];
  };
  onError?: (error: unknown) => void;
}): ReadableStream => {
  const { node: inputNode, ...payload } = input;

  // context(justinvdm, 2025-09-26): We add a marker here for our stitching logic in
  // renderDocumentHtmlStream() to find and use. It needs to live here rather than there,
  // since it needs to live in the RSC payload for hydration to work.
  const wrappedNode = (
    <>
      {inputNode}
      <div id="rwsdk-app-end" />
    </>
  );

  const wrappedInput = {
    node: wrappedNode,
    ...payload,
  };

  let firstError: { error: unknown } | undefined;

  const stream = baseRenderToRscStream(wrappedInput, createClientManifest(), {
    onError: (error: unknown) => {
      firstError ??= { error };
      // React uses a returned string as the error's digest.
      return onError?.(error);
    },
  });

  if (!pageRouteResolved) {
    return stream;
  }

  return settlePageRouteAtStreamEnd(stream, pageRouteResolved, () => {
    if (rejectOnError && firstError) {
      pageRouteResolved.reject(firstError.error);
    } else {
      pageRouteResolved.resolve();
    }
  });
};
