import type { Sach } from '../../types/library';
import type { ChatAction } from '../../../../shared/types/chatbot';
export type { ChatAction } from '../../../../shared/types/chatbot';

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  books?: Sach[];
  actions?: ChatAction[];
  timestamp: string;
  source?: 'ai' | 'local';
  sources?: string[];
  hasMore?: boolean;
  retryQuery?: string;
}

export interface QuickPromptItem {
  id: string;
  label: string;
  query: string;
}

export const QUICK_PROMPTS: QuickPromptItem[] = [
  {
    id: 'qp-attt',
    label: 'Tìm sách An toàn thông tin',
    query: 'Tìm sách An toàn thông tin',
  },
  {
    id: 'qp-rules',
    label: 'Quy định mượn & phạt trễ',
    query: 'Quy định mượn sách và phạt trễ hạn hiện nay thế nào?',
  },
  {
    id: 'qp-avail',
    label: 'Sách nào đang có sẵn?',
    query: 'Sách nào đang có sẵn tại thư viện?',
  },
  {
    id: 'qp-hours',
    label: 'Hướng dẫn đặt phòng',
    query: 'Làm sao đặt phòng học nhóm?',
  },
];
