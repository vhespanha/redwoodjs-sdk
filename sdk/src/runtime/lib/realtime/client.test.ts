import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { decode } = vi.hoisted(() => ({ decode: vi.fn() }));

vi.mock("../../client/client", () => ({ initClient: vi.fn() }));
vi.mock("react-server-dom-webpack/client.browser", () => ({
  createFromReadableStream: decode,
  encodeReply: async () => "encoded",
}));

import { NonRscNavigationError } from "../../client/navigation";
import type { TransportContext } from "../../client/types";
import { realtimeTransport } from "./client";
import {
  type ActionRequestMessage,
  type Message,
  packMessage,
  unpackMessage,
} from "./protocol";
import { MESSAGE_TYPE } from "./shared";

class FakeWebSocket extends EventTarget {
  static last: FakeWebSocket;
  binaryType = "";
  sent: Uint8Array[] = [];

  constructor() {
    super();
    FakeWebSocket.last = this;
  }

  send(data: Uint8Array) {
    this.sent.push(data);
  }

  receive(message: Message) {
    this.dispatchEvent(
      new MessageEvent("message", { data: packMessage(message).buffer }),
    );
  }
}

function connect(context: Partial<TransportContext> = {}) {
  const setRscPayload = vi.fn();
  const callServer = realtimeTransport({})({
    setRscPayload,
    ...context,
  } as TransportContext);
  const socket = FakeWebSocket.last;
  socket.dispatchEvent(new Event("open"));

  const answer = async (start: { contentType?: string } = {}) => {
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1));
    const request = unpackMessage(socket.sent[0]!) as ActionRequestMessage;
    socket.receive({
      type: MESSAGE_TYPE.ACTION_START,
      id: request.requestId,
      status: 200,
      ...start,
    });
  };

  return { callServer, answer, setRscPayload };
}

beforeEach(() => {
  vi.stubGlobal("window", {
    location: {
      href: "http://localhost/report.csv",
      host: "localhost",
    },
  });
  vi.stubGlobal("WebSocket", FakeWebSocket);
  decode.mockReset().mockResolvedValue({ actionResult: undefined });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("realtimeTransport", () => {
  it("rejects a navigation answered with something other than a page", async () => {
    const { callServer, answer, setRscPayload } = connect();

    const result = callServer(null, null, "navigation");
    await Promise.all([
      expect(result).rejects.toBeInstanceOf(NonRscNavigationError),
      answer({ contentType: "text/csv" }),
    ]);

    expect(setRscPayload).not.toHaveBeenCalled();
  });

  it("renders a navigation answered with a page", async () => {
    const { callServer, answer, setRscPayload } = connect();

    const result = callServer(null, null, "navigation");
    await answer();
    await result;

    expect(setRscPayload).toHaveBeenCalledOnce();
  });

  it("does not follow a server function redirect to a javascript: URL", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    decode.mockResolvedValue({
      actionResult: {
        __rw_action_response: {
          status: 302,
          statusText: "",
          headers: { location: "javascript:alert(1)" },
        },
      },
    });
    const { callServer, answer } = connect();

    const result = callServer("action", []);
    await answer();
    await result;

    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("unsafe redirect"),
    );
    expect(window.location.href).toBe("http://localhost/report.csv");
  });
});
