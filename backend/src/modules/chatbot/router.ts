import { Router } from 'express';
import { z } from 'zod';
import { ChatError, type createChatService } from './service';

const askSchema = z.object({
  query: z.string().trim().min(1).max(600),
  sessionId: z.string().uuid().optional(),
}).strict();

export function createChatRouter(service: ReturnType<typeof createChatService>) {
  const router = Router();
  router.post('/ask', (req, res) => {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Câu hỏi phải có từ 1–600 ký tự và phiên hội thoại hợp lệ.' });
      return;
    }
    const controller = new AbortController();
    const onClose = () => { if (!res.writableEnded) controller.abort(); };
    res.once('close', onClose);
    void service.ask(parsed.data.query, parsed.data.sessionId, controller.signal)
      .then((reply) => { if (!res.destroyed) res.json(reply); })
      .catch((error: unknown) => {
        if (res.destroyed || controller.signal.aborted) return;
        res.status(error instanceof ChatError ? error.status : 503).json({
          error: error instanceof ChatError ? error.message : 'Tra cứu đang gián đoạn. Bạn vui lòng thử lại sau.',
        });
      }).finally(() => res.off('close', onClose));
  });
  router.delete('/sessions/:id', (req, res) => {
    if (!z.string().uuid().safeParse(req.params.id).success) {
      res.status(400).json({ error: 'Phiên hội thoại không hợp lệ.' });
      return;
    }
    service.reset(req.params.id);
    res.sendStatus(204);
  });
  return router;
}
