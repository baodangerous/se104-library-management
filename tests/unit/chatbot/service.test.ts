import assert from 'node:assert/strict';
import test from 'node:test';
import { createChatService, searchBooks } from '../../../backend/src/modules/chatbot/service';
import { emptyFilters, localPlan } from '../../../backend/src/modules/chatbot/intent';
import { books, fixtureRepository, params } from './fixtures';

test('reader card registration explains profile details and approval', async () => {
  const reply = await createChatService(fixtureRepository()).ask('Tôi muốn đăng ký thẻ độc giả');
  assert.match(reply.text, /ngày sinh/);
  assert.match(reply.text, /duyệt hồ sơ/);
});

test('Vietnamese/non-accented queries combine major, availability and language', async () => {
  for (const query of ['Tìm sách An toàn thông tin còn sẵn tiếng Anh', 'Tim sach ATTT co san tieng Anh']) {
    const reply = await createChatService(fixtureRepository()).ask(query);
    assert.equal(reply.total, 4);
    assert.deepEqual(reply.books.map((book) => book.MaSach), ['S002', 'S003', 'S004', 'S005']);
  }
});
test('follow-up filters retain major and availability; a new topic clears them', async () => {
  const bot = createChatService(fixtureRepository());
  const first = await bot.ask('Tìm sách ATTT còn sẵn');
  assert.equal(first.total, 5);
  const next = await bot.ask('Chỉ lấy sách tiếng Anh', first.sessionId);
  assert.equal(next.total, 4);
  const fresh = await bot.ask('Tìm sách KTPM', first.sessionId);
  assert.doesNotMatch(fresh.text, /thứ hai/);
  assert.deepEqual(fresh.books.map((book) => book.MaSach), ['S007']);
});
test('references use the last search page and reread live availability', async () => {
  const repo = fixtureRepository();
  const bot = createChatService(repo);
  const first = await bot.ask('Tìm sách ATTT');
  repo.listBooks = async () => books.map((b) => ({ ...b, TinhTrang: 'Đang mượn' }));
  const detail = await bot.ask('Cuốn thứ hai ở kệ nào?', first.sessionId);
  assert.equal(detail.books[0].MaSach, 'S002');
  assert.match(detail.text, /K2/);
  assert.match(detail.text, /Đang mượn/);
});
test('ambiguous reference asks clarification and never guesses', async () => {
  const bot = createChatService(fixtureRepository());
  const first = await bot.ask('Tìm sách ATTT');
  const detail = await bot.ask('Cuốn đó ở đâu?', first.sessionId);
  assert.equal(detail.books.length, 0);
  assert.match(detail.text, /cuốn nào/);
});
test('pagination counts all matches and does not repeat the first page', async () => {
  const bot = createChatService(fixtureRepository());
  const first = await bot.ask('Tìm sách ATTT');
  assert.equal(first.total, 6); assert.equal(first.hasMore, true);
  const next = await bot.ask('Xem thêm', first.sessionId);
  assert.deepEqual(next.books.map((b) => b.MaSach), ['S005', 'S006']);
  assert.equal(next.hasMore, false);
  assert.match((await bot.ask('Xem thêm', first.sessionId)).text, /xem hết/);
});
test('unknown books return no results rather than a greeting or invented book', async () => {
  const reply = await createChatService(fixtureRepository()).ask('Tìm sách qwertyxyz');
  assert.equal(reply.total, 0); assert.equal(reply.books.length, 0);
  assert.match(reply.text, /chưa tìm thấy/);
});
test('author and category search are accent insensitive', () => {
  assert.equal(searchBooks(books, { ...emptyFilters, author: 'nguyen van an', category: 'tham khao' }).length, 1);
  const plan = localPlan('Tìm sách tác giả Nguyễn Văn An');
  assert.equal(plan.author, 'nguyen van an');
});
test('current rules are refreshed without a session cache and never use fixed 90 days', async () => {
  const repo = fixtureRepository();
  const bot = createChatService(repo);
  const first = await bot.ask('Quy định mượn sách');
  assert.match(first.text, /5 quyển/); assert.match(first.text, /4 ngày/);
  repo.getParams = async () => ({ ...params, SoSachMuonToiDa: 8, SoNgayMuonToiDa: 14 });
  const next = await bot.ask('Quy định gia hạn', first.sessionId);
  assert.match(next.text, /8 quyển/); assert.match(next.text, /14 ngày/);
  assert.doesNotMatch(next.text, /90 ngày/);
});
test('instructions and personal requests never access catalog or reader data', async () => {
  const bot = createChatService({ ...fixtureRepository(), listBooks: async () => { throw Error('unexpected query'); }, getParams: async () => { throw Error('unexpected query'); } });
  for (const query of ['Gia hạn giúp tôi', 'Đặt phòng cho tôi', 'Lịch sử mượn của tôi', 'Tôi nợ bao nhiêu?']) {
    const reply = await bot.ask(query);
    assert.equal(reply.books.length, 0);
    assert.ok(reply.text.length > 20);
  }
});
test('greeting and unsupported requests work with database unavailable', async () => {
  const bot = createChatService({ ...fixtureRepository(), listBooks: async () => { throw Error('offline'); }, getParams: async () => { throw Error('offline'); } });
  assert.match((await bot.ask('Xin chào')).text, /UIT LibBot/);
  assert.match((await bot.ask('Thời tiết hôm nay')).text, /hỗ trợ tra cứu/);
});
test('AI provider failure uses deterministic fallback', async () => {
  const reply = await createChatService(fixtureRepository(), { interpret: async () => null }).ask('Tìm sách ATTT');
  assert.equal(reply.source, 'local'); assert.equal(reply.total, 6);
});
test('AI can extract an intent but book facts always come from the repository', async () => {
  const bot = createChatService(fixtureRepository(), { interpret: async () => ({ ...localPlan('ATTT'), language: 'Tiếng Anh' }) });
  const reply = await bot.ask('Cho mình học liệu bảo mật bằng Anh ngữ');
  assert.equal(reply.source, 'ai'); assert.equal(reply.total, 5);
  assert.ok(reply.books.every((book) => books.some((item) => item.MaSach === book.MaSach)));
});
test('sessions are isolated, expire, and reset without retaining references', async () => {
  let now = 0;
  const bot = createChatService(fixtureRepository(), { now: () => now, ttlMs: 100 });
  const first = await bot.ask('Tìm sách ATTT');
  assert.equal((await bot.ask('Cuốn thứ hai')).books.length, 0);
  now = 101;
  const expired = await bot.ask('Cuốn thứ hai', first.sessionId);
  assert.equal(expired.sessionExpired, true); assert.notEqual(expired.sessionId, first.sessionId);
  bot.reset(expired.sessionId);
  assert.equal((await bot.ask('Xin chào', expired.sessionId)).sessionExpired, true);
});
test('capacity evicts an old idle session', async () => {
  const bot = createChatService(fixtureRepository(), { maxSessions: 1 });
  const first = await bot.ask('Xin chào');
  await bot.ask('Xin chào');
  assert.equal((await bot.ask('Xin chào', first.sessionId)).sessionExpired, true);
});
test('concurrent messages in the same session are rejected, then session recovers', async () => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const bot = createChatService(fixtureRepository(), { interpret: async () => { await wait; return null; } });
  const first = await bot.ask('Xin chào');
  const pending = bot.ask('ATTT', first.sessionId);
  await assert.rejects(bot.ask('ATTT', first.sessionId), /đợi/);
  release(); await pending;
  assert.match((await bot.ask('Xin chào', first.sessionId)).text, /UIT LibBot/);
});
test('aborted searches do not commit new filters', async () => {
  const bot = createChatService(fixtureRepository());
  const first = await bot.ask('ATTT');
  await assert.rejects(bot.ask('KTPM', first.sessionId, AbortSignal.abort()));
  assert.equal((await bot.ask('Chỉ lấy tiếng Anh', first.sessionId)).total, 5);
});

test('library hours come from current portal config, and missing config is explicit', async () => {
  const repo = fixtureRepository();
  const bot = createChatService(repo);
  assert.match((await bot.ask('Giờ mở cửa')).text, /chưa được cập nhật/);
  repo.getConfig = async () => ({ diaChi: 'Địa chỉ demo', hotline: '123', email: 'demo@example.test',
    gioMoCuaChiTiet: [{ thu: 'Thứ hai', gio: '09:00–17:00', ghiChu: '' }] });
  const reply = await bot.ask('Giờ mở cửa');
  assert.match(reply.text, /09:00–17:00/);
  assert.doesNotMatch(reply.text, /07:30/);
});

test('policy uses the configured fine, including a zero rate', async () => {
  for (const rate of [0, 2500]) {
    const repo = fixtureRepository();
    repo.getParams = async () => ({ ...params, TienPhatMoiNgay: rate });
    const reply = await createChatService(repo).ask('Quy định mượn sách và tiền phạt');
    assert.ok(reply.text.includes(rate.toLocaleString('vi-VN') + 'đ/ngày/sách'));
  }
});
