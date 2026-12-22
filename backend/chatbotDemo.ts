import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import dotenv from 'dotenv';
import { createServer } from 'vite';
import { createChatService } from './src/modules/chatbot/service';
import { createChatRouter } from './src/modules/chatbot/router';
import { createDemoRepository } from './src/modules/chatbot/demoRepository';
import { interpretWithGemini } from './src/modules/chatbot/gemini';
import { createRateLimiter } from './src/middleware/security';

dotenv.config({ path: process.env.ENV_FILE || 'backend/.env' });
const repository = createDemoRepository();
const app = express();
const server = createHttpServer(app);
app.use(express.json({ limit: '16kb' }));
app.get('/api/health', (_req, res) => res.json({ ok: true, demo: true }));
app.use('/api/v1/chatbot', createRateLimiter({ windowMs: 60_000, max: 100, message: 'Vui lòng thử lại sau một phút.' }),
  createChatRouter(createChatService(repository, { interpret: interpretWithGemini })));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Demo này chỉ cung cấp API chatbot.' }));
const vite = await createServer({
  configFile: 'frontend/vite.config.ts',
  server: { middlewareMode: true, hmr: false, ws: { server }, proxy: {} },
});
app.use(vite.middlewares);
const port = Number(process.env.CHATBOT_DEMO_PORT || 3100);
server.listen(port, '127.0.0.1', () => {
  console.log(`Chatbot demo (dữ liệu mẫu): http://127.0.0.1:${port}/chatbot-demo.html`);
});
async function close() { server.close(); await vite.close(); }
process.once('SIGINT', () => void close());
process.once('SIGTERM', () => void close());
