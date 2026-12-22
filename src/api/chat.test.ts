import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/utils/http", () => ({
  http: { request: vi.fn() },
  isAccessTokenExpired: () => false,
  refreshAccessToken: vi.fn()
}));
vi.mock("@/utils/auth", () => ({
  getToken: () => ({ accessToken: "test-token" }),
  formatToken: (t: string) => `Bearer ${t}`
}));

import { streamChatMessage } from "./chat";

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    }
  });
}

describe("streamChatMessage SSE parsing", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("joins all data: lines in a multiline SSE event and preserves whitespace", async () => {
    const sse =
      "event: delta\n" +
      "data: Line 1\n" +
      "data:   indented line 2\n" +
      "data:\n" +
      "data: Line 4  \n\n" +
      "data: [DONE]\n\n";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(makeSseStream([sse]), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" }
      })
    );

    const deltas: string[] = [];
    await streamChatMessage("sess-1", "hello", text => deltas.push(text));

    expect(deltas).toEqual(["Line 1\n  indented line 2\n\nLine 4  "]);
  });

  it("handles chunk boundaries, CRLF line endings, and trailing buffered event", async () => {
    const chunks = [
      "data: Hello ",
      "world\r\ndata: second line\r\n\r\ndata:  leading space",
      "\r\n\r\ndata: final without trailing blank"
    ];

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(makeSseStream(chunks), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" }
      })
    );

    const deltas: string[] = [];
    await streamChatMessage("sess-2", "hi", text => deltas.push(text));

    expect(deltas).toEqual([
      "Hello world\nsecond line",
      " leading space",
      "final without trailing blank"
    ]);
  });
});
