import * as React from 'react';
import { askChatbot, deleteChatSession } from './chatClient';
import type { ChatMessage } from './types';

const timeLabel = () => new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
function welcome(): ChatMessage {
  return {
    id: 'welcome', role: 'assistant', timestamp: timeLabel(), source: 'local',
    text: 'Xin chào! Mình là **UIT LibBot**. Mình giúp bạn tìm sách, tra cứu quy định trong hệ thống và hướng dẫn sử dụng thư viện. Bạn cần tìm tài liệu gì?',
  };
}

export function useLibBot() {
  const [messages, setMessages] = React.useState<ChatMessage[]>(() => [welcome()]);
  const [thinking, setThinking] = React.useState(false);
  const session = React.useRef<string | undefined>(undefined);
  const pending = React.useRef<AbortController | null>(null);
  const generation = React.useRef(0);

  React.useEffect(() => () => {
    generation.current += 1;
    pending.current?.abort();
    if (session.current) void deleteChatSession(session.current);
  }, []);

  const sendMessage = React.useCallback(async (raw: string) => {
    const query = raw.trim();
    if (!query || query.length > 600 || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const version = generation.current;
    setMessages((items) => [...items, { id: crypto.randomUUID(), role: 'user', text: query, timestamp: timeLabel() }]);
    setThinking(true);
    const timer = window.setTimeout(() => controller.abort(), 20000);
    try {
      const reply = await askChatbot({ query, sessionId: session.current }, controller.signal);
      if (generation.current !== version) return;
      session.current = reply.sessionId;
      const text = reply.sessionExpired ? `Phiên trước đã kết thúc; mình bắt đầu phiên mới.\n${reply.text}` : reply.text;
      setMessages((items) => [...items, { ...reply, text, id: crypto.randomUUID(), role: 'assistant', timestamp: timeLabel() }]);
    } catch (error) {
      if (generation.current !== version) return;
      setMessages((items) => [...items, {
        id: crypto.randomUUID(), role: 'assistant', timestamp: timeLabel(), retryQuery: query,
        text: controller.signal.aborted ? 'Tra cứu mất nhiều thời gian hơn dự kiến. Bạn có thể thử lại.'
          : error instanceof Error ? error.message : 'Kết nối tra cứu đang gián đoạn. Bạn vui lòng thử lại.',
      }]);
    } finally {
      window.clearTimeout(timer);
      if (generation.current === version) { pending.current = null; setThinking(false); }
    }
  }, []);

  const resetChat = React.useCallback(() => {
    generation.current += 1;
    pending.current?.abort();
    pending.current = null;
    if (session.current) void deleteChatSession(session.current);
    session.current = undefined;
    setThinking(false);
    setMessages([welcome()]);
  }, []);

  return { messages, thinking, sendMessage, resetChat };
}
