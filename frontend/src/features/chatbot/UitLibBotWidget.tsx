import * as React from 'react';
import { Bot, X } from 'lucide-react';
import type { Sach } from '../../types/library';
import { ChatWindow } from './ChatWindow';
import type { ChatAction } from './types';
import { useLibBot } from './useLibBot';

interface UitLibBotWidgetProps {
  onInspectBook: (book: Sach) => void;
  onOpenKnowledgeMap: (book: Sach) => void;
  onExecuteAction: (action: ChatAction) => void;
}

export function UitLibBotWidget({
  onInspectBook,
  onOpenKnowledgeMap,
  onExecuteAction,
}: UitLibBotWidgetProps) {
  const [open, setOpen] = React.useState(false);
  const { messages, thinking, sendMessage, resetChat } = useLibBot();

  const launcher = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const root = launcher.current;
    if (!root || open) return;
    let frame = 0;
    // Move the collapsed launcher only when a control would be obscured.
    const position = () => {
      frame = 0;
      const rect = root.getBoundingClientRect();
      if (!rect.width) return;
      const x = rect.left;
      const base = window.innerHeight - parseFloat(getComputedStyle(root).bottom) - rect.height;
      const targets = 'button, a[href], input, textarea, select, [role="button"], [role="tab"]';
      for (let lift = 0; lift <= 240 && base - lift > 0; lift += 60) {
        const covered = [6, rect.width / 2, rect.width - 6].some(dx =>
          [6, rect.height / 2, rect.height - 6].some(dy =>
            document.elementsFromPoint(x + dx, base - lift + dy).some(el =>
              !root.contains(el) && el.closest(targets))));
        if (!covered) {
          root.style.transform = 'translateY(-' + lift + 'px)';
          return;
        }
      }
      root.style.transform = '';
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(position); };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      root.style.transform = '';
    };
  }, [open]);

  const handleInspect = (book: Sach) => {
    setOpen(false);
    onInspectBook(book);
  };

  const handleOpenMap = (book: Sach) => {
    setOpen(false);
    onOpenKnowledgeMap(book);
  };

  const handleAction = (action: ChatAction) => {
    setOpen(false);
    onExecuteAction(action);
  };

  return (
    <div ref={launcher} className="libbot-launcher fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 flex flex-col items-end gap-3 no-print">
      {open ? (
        <ChatWindow
          messages={messages}
          thinking={thinking}
          onSend={sendMessage}
          onReset={resetChat}
          onClose={() => setOpen(false)}
          onInspectBook={handleInspect}
          onOpenKnowledgeMap={handleOpenMap}
          onExecuteAction={handleAction}
        />
      ) : null}

      {/* Floating Action Button (FAB) with gentle pulse */}
      <button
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
      </button>
    </div>
  );
}

