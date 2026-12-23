import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { decode } = vi.hoisted(() => ({ decode: vi.fn() }));

vi.mock("../../client/client", () => ({ initClient: vi.fn() }));
vi.mock("react-server-dom-webpack/client.browser", () => ({
  createFromReadableStream: decode,
  encodeReply: async () => "encoded",
}));

import type { TransportContext } from "../../client/types";
import { realtimeTransport } from "./client";
import {
  type ActionRequestMessage,
  packMessage,
  unpackMessage,
} from "./protocol";
import { MESSAGE_TYPE } from "./shared";

// Answers every request with a start message; `decode` supplies the payload.
class FakeWebSocket extends EventTarget {
  static last: FakeWebSocket;

  constructor() {
    super();
    FakeWebSocket.last = this;
  }

  send(data: Uint8Array) {
    const { requestId } = unpackMessage(data) as ActionRequestMessage;
    const start = packMessage({
      type: MESSAGE_TYPE.ACTION_START,
      id: requestId,
      status: 200,
    });
    this.dispatchEvent(new MessageEvent("message", { data: start.buffer }));
  }
}

async function redirectTo(location: string) {
  decode.mockResolvedValue({
    actionResult: {
      __rw_action_response: { status: 302, headers: { location } },
    },
  });
  const callServer = realtimeTransport({})({
    setRscPayload: vi.fn(),
  } as TransportContext);
  FakeWebSocket.last.dispatchEvent(new Event("open"));
  await callServer("action", []);
}

beforeEach(() => {
  vi.stubGlobal("window", {
    location: { href: "http://localhost/", host: "localhost" },
  });
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("loads the target of a server function redirect", async () => {
  await redirectTo("/about");

  expect(window.location.href).toBe("http://localhost/about");
  expect(console.error).not.toHaveBeenCalled();
});

it("does not follow a server function redirect to a javascript: URL", async () => {
  await redirectTo("javascript:alert(1)");

  expect(window.location.href).toBe("http://localhost/");
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("unsafe redirect"),
  );
});
