import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretWithGemini } from '../../../backend/src/modules/chatbot/gemini';
import { emptyFilters, localPlan, type Plan } from '../../../backend/src/modules/chatbot/intent';
import { createChatService, searchBooks } from '../../../backend/src/modules/chatbot/service';
import type { Sach } from '../../../shared/types/library';
import { books, fixtureRepository } from './fixtures';

const book = (id: string, title: string, overrides: Partial<Sach> = {}): Sach => ({
  ...books[1], MaSach: id, TenSach: title, TenNganh: '', TenTheLoai: 'Tham khảo',
  MoTa: '', ChuDe: '', TacGiaList: ['Demo Author'], ...overrides,
});
const topic = { ...emptyFilters, terms: 'bảo mật mạng', alternatives: ['an ninh mạng', 'network security'] };
const expandedPlan: Plan = { ...localPlan('bảo mật mạng'), ...topic };
const responseFor = (plan: unknown) => Response.json({
  candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(plan) }] } }],
});
const env = { GEMINI_API_KEY: 'test-key' };

test('complete synonym phrases broaden recall; primary matches rank first and results are unique', () => {
  const catalog = [
    book('A', 'Network Security'),
    book('B', 'Nhập môn An ninh mạng', { MoTa: 'Bảo mật mạng' }),
    book('C', 'Bảo mật mạng'),
    book('D', 'Nhập môn bảo mật mạng'),
    book('E', 'Network programming'),
    book('F', 'Security management'),
  ];
  assert.deepEqual(searchBooks(catalog, topic).map((b) => b.MaSach), ['C', 'D', 'B', 'A']);
});

test('word boundaries distinguish C, C++ and C# and do not match partial words', () => {
  const catalog = [book('C', 'Lập trình C'), book('CPP', 'Lập trình C++'), book('CS', 'Lập trình C#'), book('J', 'JavaScript')];
  for (const [terms, ids] of [['C', ['C']], ['C++', ['CPP']], ['C#', ['CS']], ['Java', []]] as const) {
    assert.deepEqual(searchBooks(catalog, { ...emptyFilters, terms }).map((b) => b.MaSach), ids);
  }
  assert.deepEqual(searchBooks(catalog, { ...emptyFilters, terms: '???' }), []);
});

test('every explicit filter still applies to expanded matches', () => {
  const catalog = [
    book('ok', 'Network Security'),
    book('loaned', 'Network Security', { TinhTrang: 'Đang mượn' }),
    book('language', 'Network Security', { NgonNgu: 'Tiếng Việt' }),
    book('major', 'Network Security', { MaNganh: 'KTPM' }),
    book('author', 'Network Security', { TacGiaList: ['Other Author'] }),
    book('category', 'Network Security', { TenTheLoai: 'Giáo trình' }),
  ];
  assert.deepEqual(searchBooks(catalog, {
    ...topic, major: 'ATTT', available: true, language: 'Tiếng Anh', author: 'demo author', category: 'tham khao',
  }).map((b) => b.MaSach), ['ok']);
});

test('Gemini corrects a typo and expands the query; results still come from the repository', async () => {
  const catalog = [book('P', 'Introduction to Python Programming'), book('J', 'Java Programming')];
  const corrected = { ...localPlan('lập trình Python'), terms: 'lập trình Python', alternatives: ['Python programming'] };
  const bot = createChatService({ ...fixtureRepository(), listBooks: async () => catalog }, {
    interpret: (query, previous, signal) => interpretWithGemini(query, previous, signal, {
      env, fetcher: async () => responseFor(corrected),
    }),
  });
  const result = await bot.ask('Tìm sách lập trinh pyhton');
  assert.equal(result.source, 'ai');
  assert.deepEqual(result.books, [catalog[0]]);
  assert.match(result.text, /Mình tìm theo \*\*lập trình Python\*\*/);
  assert.match(result.text, /Từ khóa tương đương: Python programming/);
});

test('Gemini expansions are bounded, validated and deduplicated', async () => {
  const interpret = (plan: unknown) => interpretWithGemini('bảo mật mạng', undefined, undefined, {
    env, fetcher: async () => responseFor(plan),
  });
  const result = await interpret({ ...expandedPlan, alternatives: ['BẢO MẬT MẠNG', 'Network Security', 'network   security', '!!!'] });
  assert.deepEqual(result?.alternatives, ['Network Security']);
  for (const alternatives of [Array(5).fill('network security'), [''], ['a'.repeat(161)], 'network security', [123]]) {
    assert.equal(await interpret({ ...expandedPlan, alternatives }), null);
  }
  assert.equal(await interpret({ ...expandedPlan, alternatives: undefined }), null);
  assert.deepEqual((await interpret({ ...expandedPlan, terms: '' }))?.alternatives, []);
  assert.deepEqual((await interpret({ ...expandedPlan, intent: 'OUT_OF_SCOPE' }))?.alternatives, []);
});

test('expanded search retains constraints, filters and pagination without extra AI requests', async () => {
  let calls = 0;
  const catalog = Array.from({ length: 7 }, (_, i) => book(`N${i}`, `Network Security ${i}`, {
    NgonNgu: i === 6 ? 'Tiếng Việt' : 'Tiếng Anh',
  }));
  const bot = createChatService({ ...fixtureRepository(), listBooks: async () => catalog }, {
    interpret: async () => {
      calls++;
      // Deliberately conflicting model filters must not override explicit user constraints.
      return { ...expandedPlan, major: 'KTPM', available: false };
    },
  });
  const first = await bot.ask('Tìm sách bảo mật mạng ngành ATTT còn sẵn');
  assert.equal(first.total, 7);
  const english = await bot.ask('Chỉ lấy tiếng Anh', first.sessionId);
  assert.equal(english.total, 6);
  const more = await bot.ask('Xem thêm', first.sessionId);
  assert.deepEqual(more.books.map((b) => b.MaSach), ['N4', 'N5']);
  assert.equal(calls, 1);
  assert.match(more.text, /network security/);
  const detail = await bot.ask('Cuốn thứ hai', first.sessionId);
  assert.equal(detail.books[0].MaSach, 'N5');
});

test('a new search discards old synonyms and reset discards the search context', async () => {
  let calls = 0;
  const bot = createChatService({ ...fixtureRepository(), listBooks: async () => [book('N', 'Network Security'), book('P', 'Python')] }, {
    interpret: async () => ++calls === 1 ? expandedPlan : localPlan('Python'),
  });
  const first = await bot.ask('Tìm sách bảo mật mạng');
  assert.equal(first.books[0].MaSach, 'N');
  const next = await bot.ask('Tìm sách Python', first.sessionId);
  assert.deepEqual(next.books.map((b) => b.MaSach), ['P']);
  assert.doesNotMatch(next.text, /network security/);
  bot.reset(next.sessionId);
  assert.match((await bot.ask('Xem thêm', next.sessionId)).text, /chủ đề nào/);
});

test('invalid expansion falls back; no-match queries never silently relax filters', async () => {
  const catalog = [book('N', 'Network Security', { NgonNgu: 'Tiếng Việt' })];
  const repo = { ...fixtureRepository(), listBooks: async () => catalog };
  const bot = createChatService(repo, { interpret: async () => expandedPlan });
  const result = await bot.ask('Tìm sách bảo mật mạng tiếng Anh');
  assert.equal(result.total, 0);
  assert.equal(result.books.length, 0);
  assert.match(result.text, /chưa tìm thấy/);
  const fallback = createChatService(repo, {
    interpret: (query, previous, signal) => interpretWithGemini(query, previous, signal, {
      env, fetcher: async () => responseFor({ ...expandedPlan, alternatives: Array(5).fill('network') }),
    }),
  });
  const local = await fallback.ask('Tìm sách Network Security');
  assert.equal(local.source, 'local');
  assert.deepEqual(local.books, catalog);
});
