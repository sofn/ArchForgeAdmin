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

  it("delivers a delta before the completion frame arrives", async () => {
    let controller: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
      }
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(stream, {
        headers: { "Content-Type": "text/event-stream" }
      })
    );
    const delta = vi.fn();
    let completed = false;
    const pending = streamChatMessage("session", "hello", delta).then(() => {
      completed = true;
    });
    controller.enqueue(new TextEncoder().encode("event:delta\ndata:first\n\n"));
    await vi.waitFor(() => expect(delta).toHaveBeenCalledWith("first"));
    expect(completed).toBe(false);
    controller.enqueue(new TextEncoder().encode("event:done\ndata:[DONE]\n\n"));
    await pending;
    expect(completed).toBe(true);
  });

  it("rejects error events without treating them as model text or completion", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        makeSseStream([
          "event:delta\ndata:partial\n\nevent:error\ndata:生成失败\n\nevent:done\ndata:[DONE]\n\n"
        ]),
        { headers: { "Content-Type": "text/event-stream" } }
      )
    );
    const delta = vi.fn();
    await expect(streamChatMessage("session", "hello", delta)).rejects.toThrow(
      "生成失败"
    );
    expect(delta.mock.calls).toEqual([["partial"]]);
  });

  it("preserves literal completion text in a delta and reports a later error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        makeSseStream([
          "event:delta\ndata:[DONE]\n\nevent:delta\ndata:continued\n\nevent:error\ndata:生成失败\n\n"
        ]),
        { headers: { "Content-Type": "text/event-stream" } }
      )
    );
    const delta = vi.fn();
    await expect(streamChatMessage("session", "hello", delta)).rejects.toThrow(
      "生成失败"
    );
    expect(delta.mock.calls).toEqual([["[DONE]"], ["continued"]]);
  });

  it("requires an explicit done event even after literal completion text", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(makeSseStream(["event:delta\ndata:[DONE]\n\n"]), {
        headers: { "Content-Type": "text/event-stream" }
      })
    );
    const delta = vi.fn();
    await expect(streamChatMessage("session", "hello", delta)).rejects.toThrow(
      "聊天连接在生成完成前中断"
    );
    expect(delta).toHaveBeenCalledWith("[DONE]");
  });

  it("rejects an interrupted stream and an invalid completion frame", async () => {
    for (const wire of [
      "event:delta\ndata:partial\n\n",
      "event:done\ndata:wrong\n\n"
    ]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(makeSseStream([wire]), {
          headers: { "Content-Type": "text/event-stream" }
        })
      );
      await expect(
        streamChatMessage("session", "hello", vi.fn())
      ).rejects.toThrow();
    }
  });

  it("aborts the fetch and cancels its reader when stopped", async () => {
    const cancel = vi.fn();
    let controller: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
      },
      cancel
    });
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(stream, {
        headers: { "Content-Type": "text/event-stream" }
      })
    );
    const abort = new AbortController();
    const delta = vi.fn();
    const pending = streamChatMessage("session", "hello", delta, abort.signal);
    controller.enqueue(new TextEncoder().encode("event:delta\ndata:first\n\n"));
    await vi.waitFor(() => expect(delta).toHaveBeenCalled());
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal: abort.signal })
    );
  });

  it("handles CRLF split between chunks and ignores unrelated event types", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        makeSseStream([
          "event:heartbeat\ndata:ignore\n\nevent:delta\r",
          "\ndata:  indented\r",
          "\n\r",
          "\nevent:done\r\ndata:[DONE]\r\n\r\n"
        ]),
        { headers: { "Content-Type": "text/event-stream" } }
      )
    );
    const delta = vi.fn();
    await streamChatMessage("session", "hello", delta);
    expect(delta.mock.calls).toEqual([["  indented"]]);
  });

  it("joins all data: lines in Spring SseEmitter format and preserves leading/trailing indentation", async () => {
    const sse =
      "event:delta\n" +
      "data:def answer():\n" +
      "data:    return 1\n" +
      "data:\n" +
      "data:  - nested  \n\n" +
      "event:done\ndata:[DONE]\n\n";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(makeSseStream([sse]), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" }
      })
    );

    const deltas: string[] = [];
    await streamChatMessage("sess-1", "hello", text => deltas.push(text));

    expect(deltas).toEqual(["def answer():\n    return 1\n\n  - nested  "]);
  });

  it("handles chunk boundaries, CRLF line endings, and trailing buffered event", async () => {
    const chunks = [
      "data:Hello ",
      "world\r\ndata:  second line\r\n\r\ndata: leading space",
      "\r\n\r\ndata:final without trailing blank\r\n\r\nevent:done\r\ndata:[DONE]"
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
      "Hello world\n  second line",
      " leading space",
      "final without trailing blank"
    ]);
  });
});
