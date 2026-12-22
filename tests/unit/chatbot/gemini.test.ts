import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_GEMINI_MODEL, interpretWithGemini } from '../../../backend/src/modules/chatbot/gemini';
import { localPlan } from '../../../backend/src/modules/chatbot/intent';
const env = { GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-test-model' };
const success = () => Response.json({ candidates: [{ finishReason: 'STOP', content: {
  parts: [{ text: JSON.stringify(localPlan('ATTT')) }],
} }] });

test('missing key, disabled AI, invalid model and pre-aborted request make no network call', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; return success(); };
  for (const config of [{}, { ...env, GEMINI_API_KEY: '  ' }, { ...env, CHATBOT_AI_ENABLED: 'false' },
    { ...env, GEMINI_MODEL: '../other' }, { OPENAI_API_KEY: 'old-key', OPENAI_MODEL: 'old-model' }]) {
    assert.equal(await interpretWithGemini('ATTT', undefined, undefined, { env: config, fetcher }), null);
  }
  assert.equal(await interpretWithGemini('ATTT', undefined, AbortSignal.abort(), { env, fetcher }), null);
  assert.equal(calls, 0);
});

test('Gemini uses a header key, JSON schema and minimal context; validates the returned plan', async () => {
  let sentUrl = '';
  let sentInit: RequestInit | undefined;
  const previous = { terms: 'security', alternatives: ['bảo mật'], major: 'ATTT', author: null, category: null, language: null, available: true };
  const result = await interpretWithGemini('Chỉ lấy tiếng Anh', previous, undefined, {
    env, fetcher: async (url, init) => { sentUrl = String(url); sentInit = init; return success(); },
  });
  assert.equal(sentUrl, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent');
  assert.equal(new Headers(sentInit?.headers).get('x-goog-api-key'), 'test-key');
  assert.doesNotMatch(sentUrl, /test-key/);
  const body = JSON.parse(String(sentInit?.body));
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.responseJsonSchema.additionalProperties, false);
  assert.equal(body.generationConfig.responseJsonSchema.properties.alternatives.maxItems, 4);
  assert.ok(body.generationConfig.responseJsonSchema.required.includes('alternatives'));
  assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), { query: 'Chỉ lấy tiếng Anh', previousFilters: previous });
  assert.equal(body.contents[0].role, 'user');
  assert.ok(body.systemInstruction.parts[0].text.includes('HOW_TO'));
  assert.equal(result?.major, 'ATTT');
});

test('a key alone uses the default Gemini model', async () => {
  let sentUrl = '';
  const result = await interpretWithGemini('ATTT', undefined, undefined, {
    env: { GEMINI_API_KEY: 'test-key' },
    fetcher: async (url) => { sentUrl = String(url); return success(); },
  });
  assert.ok(sentUrl.endsWith(`/models/${DEFAULT_GEMINI_MODEL}:generateContent`));
  assert.equal(result?.major, 'ATTT');
});

test('quota, authentication, safety, truncated output and invalid plans fall back', async () => {
  const replies = [
    ...[400, 403, 429, 503].map((status) => new Response('', { status })),
    Response.json({ promptFeedback: { blockReason: 'SAFETY' } }),
    Response.json({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: JSON.stringify(localPlan('ATTT')) }] } }] }),
    Response.json({ candidates: [{ finishReason: 'SAFETY' }] }),
    Response.json({ candidates: [] }),
    ...['not json', '{"intent":"DELETE_ALL"}'].map((text) => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] })),
  ];
  for (const response of replies) {
    assert.equal(await interpretWithGemini('ATTT', undefined, undefined, { env, fetcher: async () => response }), null);
  }
});

test('ignores non-answer parts and joins the JSON answer text', async () => {
  const json = JSON.stringify(localPlan('ATTT'));
  const result = await interpretWithGemini('ATTT', undefined, undefined, {
    env, fetcher: async () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { thought: true, text: 'test placeholder' }, { text: json.slice(0, 20) }, { text: json.slice(20) },
    ] } }] }),
  });
  assert.equal(result?.major, 'ATTT');
});

test('network failure falls back without exposing upstream message', async () => {
  assert.equal(await interpretWithGemini('ATTT', undefined, undefined, { env, fetcher: async () => { throw Error('secret upstream body'); } }), null);
});

test('timeout aborts an outstanding request and returns fallback', async () => {
  let aborted = false;
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    const result = await interpretWithGemini('ATTT', undefined, undefined, {
      env: { ...env, CHATBOT_TIMEOUT_MS: '100' },
      fetcher: async (_url, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => { aborted = true; reject(init.signal?.reason); }, { once: true });
      }),
    });
    assert.equal(result, null); assert.equal(aborted, true);
  } finally { clearTimeout(keepAlive); }
});
