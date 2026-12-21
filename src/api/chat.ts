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
  onDelta: (text: string) => void
) {
  const url = `/api/admin/chat/sessions/${encodeURIComponent(sessionId)}/messages`;
  const send = (accessToken: string | undefined) =>
    fetch(url, {
      method: "POST",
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
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";
    for (const chunk of chunks) {
      const dataLine = chunk.split("\n").find(line => line.startsWith("data:"));
      if (!dataLine) continue;
      const payload = dataLine.slice(5).trim();
      if (payload && payload !== "[DONE]") {
        onDelta(payload);
      }
    }
  }
}
