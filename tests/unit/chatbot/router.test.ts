import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { createChatRouter } from '../../../backend/src/modules/chatbot/router';
import { createChatService } from '../../../backend/src/modules/chatbot/service';
import { createRateLimiter } from '../../../backend/src/middleware/security';
import { fixtureRepository } from './fixtures';

test('HTTP conversation: validation, grounded search, detail, reset and unknown routes', async (t) => {
  const app = express(); app.use(express.json());
  app.use('/api/v1/chatbot', createChatRouter(createChatService(fixtureRepository())));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/chatbot`;
  const ask = (body: unknown) => fetch(`${base}/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  for (const body of [{ query: '' }, { query: 'a'.repeat(601) }, { query: 'ATTT', context: { availableBooks: 999 } }, { query: 'ATTT', sessionId: 'fake' }]) {
    assert.equal((await ask(body)).status, 400);
  }
  const first = await (await ask({ query: 'ATTT còn sẵn' })).json();
  assert.equal(first.total, 5);
  assert.ok(first.books.every((book: Record<string, unknown>) => !('NguoiDangMuon' in book)));
  const detail = await (await ask({ query: 'Cuốn thứ hai', sessionId: first.sessionId })).json();
  assert.equal(detail.books[0].MaSach, 'S002');
  assert.equal((await fetch(`${base}/sessions/${first.sessionId}`, { method: 'DELETE' })).status, 204);
  assert.equal((await (await ask({ query: 'Cuốn thứ hai', sessionId: first.sessionId })).json()).sessionExpired, true);
  assert.equal((await fetch(`${base}/renew`, { method: 'POST' })).status, 404);
});

test('HTTP repository failure returns safe retryable error and rate limit is enforced', async (t) => {
  const app = express(); app.use(express.json());
  app.use('/api/v1/chatbot', createRateLimiter({ max: 1, windowMs: 60000, message: 'Thử lại sau' }),
    createChatRouter(createChatService({ ...fixtureRepository(), async listBooks() { throw Error('postgres password=secret'); } })));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/chatbot/ask`;
  const ask = () => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'ATTT' }) });
  const first = await ask(); assert.equal(first.status, 503);
  assert.doesNotMatch(await first.text(), /password|secret/);
  assert.equal((await ask()).status, 429);
});
