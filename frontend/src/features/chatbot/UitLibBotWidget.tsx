import * as React from 'react';
import { Bot, X } from 'lucide-react';
import type { Sach } from '../../types/library';
import { ChatWindow } from './ChatWindow';
import type { ChatAction } from './types';
import { useLibBot } from './useLibBot';

interface UitLibBotWidgetProps {
  onInspectBook: (book: Sach) => void;
  onExecuteAction: (action: ChatAction) => void;
}

export function UitLibBotWidget({
  onInspectBook,
  onExecuteAction,
}: UitLibBotWidgetProps) {
  const [open, setOpen] = React.useState(false);
  const { messages, thinking, sendMessage, resetChat } = useLibBot();

  React.useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  const handleInspect = (book: Sach) => {
    setOpen(false);
    onInspectBook(book);
  };

  const handleAction = (action: ChatAction) => {
    setOpen(false);
    onExecuteAction(action);
  };

  return (
    <div className="libbot-launcher fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 no-print">
      <div
        aria-hidden={!open}
        className={`fixed inset-0 z-[60] transition-[opacity,visibility] duration-300 ${open ? 'visible opacity-100' : 'invisible pointer-events-none opacity-0'}`}
      >
        <button
          type="button"
          aria-label="Đóng trợ lý UIT LibBot"
          tabIndex={open ? 0 : -1}
          onClick={() => setOpen(false)}
          className="absolute inset-0 cursor-default bg-slate-950/30 backdrop-blur-[1px]"
        />
        <aside
          className={`fixed inset-x-0 bottom-0 h-[min(82dvh,760px)] w-full rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl transition-transform duration-300 ease-out md:inset-y-0 md:right-0 md:bottom-auto md:left-auto md:h-full md:w-[min(460px,48vw)] md:rounded-none md:border-l md:border-t-0 md:translate-y-0 ${open ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-x-full'}`}
        >
          <ChatWindow
            active={open}
            messages={messages}
            thinking={thinking}
            onSend={sendMessage}
            onReset={resetChat}
            onClose={() => setOpen(false)}
            onInspectBook={handleInspect}
            onExecuteAction={handleAction}
          />
        </aside>
      </div>

      {/* Floating Action Button (FAB) with gentle pulse */}
      {!open ? <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Thu gọn trợ lý UIT LibBot' : 'Mở trợ lý AI UIT LibBot'}
        className="relative group flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br from-[#0054A6] to-[#003B73] text-white shadow-lg shadow-[#0054A6]/30 hover:shadow-xl hover:scale-105 transition-all cursor-pointer"
      >
        {!open ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full bg-[#0054A6]/35 animate-ping [animation-duration:2.6s]"
          />
        ) : null}
        <span className="relative z-10 flex items-center justify-center">
          {open ? <X className="w-6 h-6" /> : <Bot className="w-6 h-6" />}
        </span>

        {!open ? (
          <span className="pointer-events-none hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-900/90 text-white text-xs font-medium shadow-md whitespace-nowrap absolute right-16 opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all">
            Hỏi UIT LibBot
          </span>
        ) : null}
      </button> : null}
    </div>
  );
}

