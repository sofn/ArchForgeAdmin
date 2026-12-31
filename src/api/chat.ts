import { http, isAccessTokenExpired, refreshAccessToken } from "@/utils/http";
import { getToken, formatToken } from "@/utils/auth";
import type { ApiResponse } from "@/utils/http/types.d";

// Backend chat endpoints return Map<String,Object> — no named schema exists in
// the contract yet, so these stay hand-written (contract has nothing better).
export type ChatConfigStatus = {
  provider: string;
  model: string;
  baseUrl: string;
  configured: boolean;
};

export const getChatConfig = () =>
  http.request<ApiResponse<ChatConfigStatus>>("get", "/admin/chat/config");

export const createChatSession = () =>
  http.request<ApiResponse<{ id: string }>>("post", "/admin/chat/sessions");

export const listChatSessions = () =>
  http.request<ApiResponse<Array<{ id: string }>>>(
    "get",
    "/admin/chat/sessions"
  );

export async function streamChatMessage(
  sessionId: string,
  content: string,
  onDelta: (text: string) => void,
  signal?: AbortSignal
) {
  signal?.throwIfAborted();
  const url = `/api/admin/chat/sessions/${encodeURIComponent(sessionId)}/messages`;
  const send = (accessToken: string | undefined) =>
    fetch(url, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(accessToken ? { Authorization: formatToken(accessToken) } : {})
      },
      body: JSON.stringify({ content })
    });

  const token = getToken();
  let accessToken = token?.accessToken;
  if (token && isAccessTokenExpired(token) && token.refreshToken) {
    accessToken = await refreshAccessToken();
  }
  let response = await send(accessToken);
  if (response.status === 401 && getToken()?.refreshToken) {
    accessToken = await refreshAccessToken();
    response = await send(accessToken);
  }
  if (!response.ok || !response.body) {
    throw new Error(`chat failed: ${response.status}`);
  }
  if (
    !response.headers
      .get("Content-Type")
      ?.toLowerCase()
      .startsWith("text/event-stream")
  ) {
    await response.body.cancel();
    throw new Error("聊天服务未返回事件流");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;
  const abort = () => {
    void reader.cancel(signal?.reason).catch(() => undefined);
  };
  signal?.addEventListener("abort", abort, { once: true });

  const emitEvent = (eventBlock: string) => {
    if (completed) return;
    const dataLines: string[] = [];
    let event = "";
    for (const line of eventBlock.split(/\r\n|\r|\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      // Spring sends data:<payload> with no separator space; preserve code indentation.
      if (line.startsWith("data:")) dataLines.push(line.slice(5));
    }
    const payload = dataLines.join("\n");
    if (event === "error") throw new Error(payload || "聊天生成失败");
    if (event === "done" && payload === "[DONE]") {
      completed = true;
    } else if (event === "done") {
      throw new Error("聊天服务返回了无效的完成事件");
    } else if (
      payload &&
      (!event || event === "delta" || event === "message")
    ) {
      onDelta(payload);
    }
  };

  const consume = () => {
    let separator: RegExpExecArray | null;
    while ((separator = /\r?\n\r?\n|\r\r/.exec(buffer)) !== null) {
      const block = buffer.slice(0, separator.index);
      buffer = buffer.slice(separator.index + separator[0].length);
      emitEvent(block);
      if (completed) break;
    }
  };

  try {
    while (!completed) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      consume();
    }
    buffer += decoder.decode();
    consume();
    if (!completed && buffer) emitEvent(buffer);
    signal?.throwIfAborted();
    if (!completed) throw new Error("聊天连接在生成完成前中断");
  } finally {
    signal?.removeEventListener("abort", abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
