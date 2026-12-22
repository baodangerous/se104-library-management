import type { Sach } from './library';
import type { PortalTabId } from './portal';

export interface ChatAction {
  label: string;
  targetTab: PortalTabId;
  majorFilter?: string;
}

export interface ChatRequest {
  query: string;
  sessionId?: string;
}

export interface ChatResponse {
  sessionId: string;
  sessionExpired: boolean;
  text: string;
  books: Sach[];
  actions: ChatAction[];
  sources: string[];
  source: 'ai' | 'local';
  total?: number;
  hasMore?: boolean;
}
