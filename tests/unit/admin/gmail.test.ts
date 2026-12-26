import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { isAuthEmailConfigured, sendAuthEmail } from '../../../backend/src/shared/auth-email';

test('Gmail uses TLS and an app password for all auth mail, with no automatic fallback', async (t) => {
  Object.assign(process.env, { AUTH_EMAIL_PROVIDER: 'gmail', GMAIL_USER: 'uit@example.test',
    GMAIL_APP_PASSWORD: '', RESEND_API_KEY: 'unused', AUTH_EMAIL_FROM: 'unused@example.test' });
  const http = t.mock.method(globalThis, 'fetch', async () => { throw Error('unexpected HTTP'); });
  assert.equal(isAuthEmailConfigured(), false);
  await assert.rejects(sendAuthEmail('reader@example.test', 'Subject', 'Body'), /not configured/);
  process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
  assert.ok(isAuthEmailConfigured());
  let fail = false;
  const sent: unknown[] = [];
  const smtp = t.mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (mail: unknown) => {
      if (fail) throw Error('sensitive SMTP reply');
      sent.push(mail);
    },
  }));
  await sendAuthEmail('reader@example.test', 'Thư mời', '<p>Body</p>');
  assert.deepEqual(sent, [{ from: { name: 'Thư viện UIT', address: 'uit@example.test' },
    to: { name: '', address: 'reader@example.test' }, subject: 'Thư mời', html: '<p>Body</p>' }]);
  assert.deepEqual(smtp.mock.calls[0].arguments[0], {
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: 'uit@example.test', pass: 'abcdefghijklmnop' },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  fail = true;
  await assert.rejects(sendAuthEmail('reader@example.test', 'Subject', 'Body'), { message: 'Gmail SMTP delivery failed.' });
  assert.equal(http.mock.callCount(), 0);
});
