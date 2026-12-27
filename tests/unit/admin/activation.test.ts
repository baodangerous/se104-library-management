import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import bcrypt from 'bcryptjs';

test('only the latest invitation can set the initial password and it is consumed once', async (t) => {
  process.env.ENV_FILE = 'tests/nonexistent.env';
  process.env.JWT_SECRET = 'test-only-secret-for-isolated-admin-invites';
  process.env.DATABASE_URL = 'postgresql://localhost:1/test';
  process.env.RESEND_API_KEY = 'test';
  process.env.AUTH_EMAIL_PROVIDER = 'resend';
  process.env.AUTH_EMAIL_FROM = 'demo@example.test';
  process.env.FRONTEND_URL = 'https://library.example.test';
  const { postgres } = await import('../../../backend/src/database/postgres');
  const { inviteAccount, activationHash } = await import('../../../backend/src/modules/auth/activation');
  const { apiV1Router } = await import('../../../backend/src/api/v1/adapter');
  const app = express();
  app.use(express.json());
  app.use('/api/v1', apiV1Router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const request = globalThis.fetch;
  let digest: string | null = null;
  let passwordHash = '';
  let token = '';
  let reject = true;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.resend.com/emails');
    const { html } = JSON.parse(String(init.body));
    token = html.match(/activateToken=([\w-]+)/)[1];
    return new Response('', { status: reject ? 403 : 200 });
  });
  t.mock.method(postgres, 'one', async (sql: string, [hash]: string[]) => {
    if (sql.startsWith('SELECT')) return digest === hash ? {} : undefined;
    digest = hash;
    return { Email: 'reader@example.test', HoTen: 'Demo' };
  });
  t.mock.method(postgres, 'execute', async (_sql: string, [hash, password]: string[]) => {
    if (digest !== hash) return 0;
    digest = null;
    if (password) passwordHash = password;
    return 1;
  });
  assert.equal(await inviteAccount(2), false);
  assert.equal(digest, null);
  reject = false;
  assert.equal(await inviteAccount(2), true);
  const oldToken = token;
  assert.equal(await inviteAccount(2), true);
  assert.notEqual(oldToken, token);
  assert.equal(digest, activationHash(token));
  const validPassword = 'My-password1';
  const activate = async (value: string, newPassword = validPassword, confirmPassword = newPassword) => {
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1/auth/activate';
    return (await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: value, newPassword, confirmPassword }) })).status;
  };
  assert.equal(await activate(oldToken), 400);
  assert.equal(await activate(token, validPassword, 'different'), 400);
  assert.equal(await activate(token, 'my-password'), 400);
  assert.equal(digest, activationHash(token));
  assert.equal(passwordHash, '');
  assert.equal(await activate(token), 200);
  assert.equal(await activate(token), 400);
  assert.ok(await bcrypt.compare(validPassword, passwordHash));
});
