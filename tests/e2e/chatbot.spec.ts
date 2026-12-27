import { test, expect, type Page } from '@playwright/test';
import { createInitialDatabase } from '../../shared/database/seedData';
import { createDemoRepository } from '../../backend/src/modules/chatbot/demoRepository';
import { createChatService } from '../../backend/src/modules/chatbot/service';
import { interpretWithGemini } from '../../backend/src/modules/chatbot/gemini';
import { localPlan } from '../../backend/src/modules/chatbot/intent';

async function openChat(page: Page) {
  await page.goto('/chatbot-demo.html');
  await page.getByRole('button', { name: 'Mở trợ lý AI UIT LibBot' }).click();
}
async function ask(page: Page, query: string) {
  await page.getByRole('textbox', { name: 'Câu hỏi cho chatbot' }).fill(query);
  await page.getByRole('button', { name: 'Gửi câu hỏi' }).click();
  await expect(page.getByText('UIT LibBot đang tra cứu dữ liệu thư viện...')).toHaveCount(0);
}
test('corrected and expanded searches display their terms and real demo book cards', async ({ page }) => {
  // Run the real adapter/service/search against demo data with only Google's response mocked.
  // This UI scenario does not validate connectivity to Google or the production database.
  let aiCalls = 0;
  const bot = createChatService(createDemoRepository(), {
    interpret: (query, previous, signal) => interpretWithGemini(query, previous, signal, {
      env: { GEMINI_API_KEY: 'test-key' },
      fetcher: async () => {
        aiCalls++;
        return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
          ...localPlan('lập trình Python'), terms: 'lập trình Python', alternatives: ['Python programming'],
        }) }] } }] });
      },
    }),
  });
  await page.route('**/api/v1/chatbot/ask', async (route) => {
    const { query, sessionId } = route.request().postDataJSON();
    await route.fulfill({ json: await bot.ask(query, sessionId) });
  });
  await openChat(page);
  await ask(page, 'Tìm sách lập trinh pyhton');
  await expect(page.getByRole('log')).toContainText('Mình tìm theo lập trình Python');
  await expect(page.getByRole('log')).toContainText('Từ khóa tương đương: Python programming');
  await expect(page.getByRole('log')).toContainText('Introduction to Python Programming');
  await ask(page, 'Chỉ lấy tiếng Anh');
  await expect(page.getByRole('log')).toContainText('Introduction to Python Programming');
  expect(aiCalls).toBe(1);
  await page.getByRole('button', { name: 'Chi tiết', exact: true }).last().click();
  await expect(page.getByRole('region', { name: 'Chi tiết sách demo' })).toBeVisible();
});

test('search, follow-up, details and navigation work against the real chatbot HTTP server', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await openChat(page);
  await ask(page, 'Tìm sách An toàn thông tin còn sẵn');
  await expect(page.getByRole('log')).toContainText('Tìm thấy');
  await ask(page, 'Chỉ lấy sách tiếng Anh');
  await ask(page, 'Cuốn thứ hai ở kệ nào?');
  await expect(page.getByRole('log')).toContainText('Kệ sách:');
  await expect(page.getByRole('log')).toContainText('Nguồn: Danh mục sách hiện tại');
  await page.getByRole('button', { name: 'Chi tiết', exact: true }).last().click();
  await expect(page.getByRole('region', { name: 'Chi tiết sách demo' })).toBeVisible();
  await page.getByRole('button', { name: 'Mở trợ lý AI UIT LibBot' }).click();
  await ask(page, 'Làm sao đặt phòng học nhóm?');
  await expect(page.getByRole('log')).toContainText('Mình chưa đặt phòng cho bạn');
  await page.getByRole('button', { name: 'Mở dịch vụ thư viện' }).click();
  await expect(page.getByRole('status')).toContainText('services');
  expect(errors).toEqual([]);
});

test('current rules, no result and reset behave correctly', async ({ page }) => {
  await openChat(page);
  await ask(page, 'Quy định mượn và phạt trễ hạn');
  await expect(page.getByRole('log')).toContainText('5 quyển');
  await expect(page.getByRole('log')).toContainText('4 ngày');
  await ask(page, 'Tìm sách qwertyxyz');
  await expect(page.getByRole('log')).toContainText('chưa tìm thấy');
  await page.getByRole('button', { name: 'Làm mới hội thoại' }).click();
  await expect(page.getByRole('log')).not.toContainText('qwertyxyz');
  await ask(page, 'Cuốn thứ hai');
  await expect(page.getByRole('log')).toContainText('Bạn muốn hỏi cuốn nào');
  const dialog = page.getByRole('dialog');
  const rect = await dialog.boundingBox();
  expect(rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  await expect(page.getByRole('textbox')).toHaveAttribute('maxlength', '600');
});

test('network failure offers retry and reset ignores a delayed response', async ({ page }) => {
  await openChat(page);
  await page.route('**/api/v1/chatbot/ask', (route) => route.fulfill({ status: 503, json: { error: 'Tra cứu đang gián đoạn.' } }), { times: 1 });
  await ask(page, 'Tìm sách ATTT');
  await expect(page.getByRole('button', { name: 'Thử lại câu hỏi' })).toBeEnabled();
  await page.getByRole('button', { name: 'Thử lại câu hỏi' }).click();
  await expect(page.getByRole('log')).toContainText('Tìm thấy');
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1/chatbot/ask', async (route) => {
    await gate;
    await route.fulfill({ json: { sessionId: '00000000-0000-4000-8000-000000000000', text: 'STALE_RESPONSE', books: [] } }).catch(() => {});
  }, { times: 1 });
  await page.getByRole('textbox').fill('ATTT');
  const requested = page.waitForRequest('**/api/v1/chatbot/ask');
  await page.getByRole('button', { name: 'Gửi câu hỏi' }).click(); await requested;
  await page.getByRole('button', { name: 'Làm mới hội thoại' }).click();
  release();
  await ask(page, 'Xin chào');
  await expect(page.getByRole('log')).not.toContainText('STALE_RESPONSE');
});

for (const mode of ['guest', 'reader'] as const) {
  test(`widget integrates with the actual ${mode} website shell`, async ({ page }) => {
    const db = createInitialDatabase();
    const catalog = await createDemoRepository().listBooks();
    const user = { MaTaiKhoan: 1, TenDangNhap: 'demo-reader', HoTen: 'Độc giả demo', VaiTro: 'READER', MaDocGia: 'DG001', TrangThai: 'ACTIVE' };
    // Only surrounding library APIs are fixtures. Chat requests use the real HTTP service.
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.startsWith('/api/v1/chatbot/')) return route.continue();
      const responses: Record<string, unknown> = {
        '/api/v1/ops/permissions/me': { grants: ['CATALOG_VIEW', 'ACQ_REQUEST'] },
        '/api/v1/auth/me': { user }, '/api/v1/public/books': catalog, '/api/v1/public/categories': db.THELOAI,
        '/api/v1/public/regulations': db.THAMSO[0], '/api/v1/public/rooms': db.PHONGHOP,
        '/api/v1/public/stats': { roomCount: db.PHONGHOP.length, readerCount: 0 },
        '/api/v1/public/portal-bundle': { majors: db.NGANHHOC, news: db.TINTUC, shelves: db.TUSACHCHUYENDE, config: db.CAUHINHCONG, guide: db.HUONGDAN },
        '/api/v1/reader/profile': { docGia: db.DOCGIA[0], lichSuMuon: [], phieuThuPhat: [], thamSo: db.THAMSO[0] },
        '/api/v1/notifications': { unreadCount: 0, items: [] },
      };
      await route.fulfill({ json: responses[path] ?? [] });
    });
    if (mode === 'reader') await page.addInitScript((reader) => {
      localStorage.setItem('uit_library_jwt_v1', 'test-token');
      localStorage.setItem('uit_library_session_v2', JSON.stringify({ user: reader, mode: 'workspace' }));
    }, user);
    await page.goto('/');
    await page.getByRole('button', { name: 'Mở trợ lý AI UIT LibBot' }).click();
    await ask(page, 'Làm sao đặt phòng học nhóm?');
    await page.getByRole('button', { name: 'Mở dịch vụ thư viện' }).click();
    await expect(page.getByRole('heading', { name: 'Dịch vụ Thư viện trực tuyến' })).toBeVisible();
    await page.getByRole('button', { name: 'Mở trợ lý AI UIT LibBot' }).click();
    await ask(page, 'Tìm sách ATTT');
    await expect(page.getByRole('log')).toContainText('Tìm thấy');
    await page.getByRole('button', { name: 'Mở trang tra cứu', exact: true }).last().click();
    await expect(page.getByRole('dialog', { name: 'Trợ lý AI Thư viện UIT (UIT LibBot)' })).toHaveCount(0);
    if (mode === 'guest') await expect(page).toHaveURL(/#\/catalog$/);
    else await expect(page.getByRole('heading', { name: 'Tra cứu & Sách mới', exact: true })).toBeVisible();
  });
}
