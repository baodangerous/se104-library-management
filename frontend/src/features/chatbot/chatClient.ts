import type {
  ChatRequest,
  ChatResponse,
} from "../../../../shared/types/chatbot";
import { apiUrl } from "../../services/apiClient";

export async function askChatbot(
  request: ChatRequest,
  signal: AbortSignal,
): Promise<ChatResponse> {
  const response = await fetch(apiUrl("/chatbot/ask"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      body?.error || "Không thể kết nối chatbot. Bạn vui lòng thử lại.",
    );
  if (
    !body ||
    typeof body.sessionId !== "string" ||
    typeof body.text !== "string" ||
    !Array.isArray(body.books)
  ) {
    throw new Error("Phản hồi chatbot không hợp lệ. Bạn vui lòng thử lại.");
  }
  return body;
}

export async function deleteChatSession(sessionId: string): Promise<void> {
  await fetch(apiUrl(`/chatbot/sessions/${encodeURIComponent(sessionId)}`), {
    method: "DELETE",
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}
