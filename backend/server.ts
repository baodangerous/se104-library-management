import express from 'express';
import { apiRouter } from './server/routes/index';
import { chatbotRouter } from './server/chatbotRoute';
import { createRateLimiter, corsMiddleware, securityHeaders } from './server/security';
import { postgres } from './server/postgres';
import { asyncHandler } from './server/postgres';

const PORT = Number(process.env.PORT) || 3000;
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', asyncHandler(async (_req, res) => {
    await postgres.query('SELECT 1');
    res.json({
      ok: true,
      status: 'UP',
      db: 'supabase-postgres',
      timestamp: new Date().toISOString(),
    });
  }));

  const chatbotLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    message: 'Bạn gửi câu hỏi quá nhanh. Vui lòng thử lại sau 1 phút.',
  });

  app.use('/api/chatbot', chatbotLimiter, chatbotRouter);
  app.use('/api', apiRouter);

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', error);
    res.status(500).json({ error: 'Có lỗi xảy ra khi xử lý yêu cầu.' });
  });

  await postgres.query('SELECT 1');
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UIT Library API running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start UIT Library server:', err);
  process.exit(1);
});


