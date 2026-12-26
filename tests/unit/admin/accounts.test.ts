import assert from 'node:assert/strict';
import test from 'node:test';
import { adminService } from '../../../frontend/src/services/adminService';
import { apiRequest } from '../../../frontend/src/services/apiClient';
import { parseHashRoute } from '../../../frontend/src/lib/hashRouter';
import { NAV_ITEMS } from '../../../frontend/src/features/workspace/layout/navConfig';

test('admin edits round-trip through the v1 account fields returned by the server', async (t) => {
  let record = { accountId: 7, tenDangNhap: 'demo', cardStatus: 'LOCKED', fullName: 'Demo',
    email: 'demo@example.test', role: 'LIBRARIAN', readerId: null, createdAt: '2026-01-01' };
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'PUT') {
      assert.equal(url, '/api/v1/accounts/7');
      const input = JSON.parse(String(init.body));
      record = { ...record, cardStatus: input.status, role: input.role, fullName: input.fullName,
        email: input.email, readerId: input.readerId };
      return Response.json(record);
    }
    assert.equal(url, '/api/v1/accounts');
    return Response.json([record]);
  });
  const [original] = await adminService.listAccounts();
  assert.equal(original.TrangThai, 'LOCKED');
  const changes = { TrangThai: 'ACTIVE', VaiTro: 'READER', MaDocGia: 'DG01',
    HoTen: 'Demo Reader', Email: 'reader@example.test' } as const;
  const saved = await adminService.updateAccount(original.MaTaiKhoan, changes);
  const [reloaded] = await adminService.listAccounts();
  assert.deepEqual(reloaded, saved);
  assert.deepEqual(saved, { ...changes, TenDangNhap: 'demo', MaTaiKhoan: 7, NgayTao: '2026-01-01' });
});

test('catalog values survive conversion to the display model', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    tenSach: 'Demo', publisher: 'UIT', publishedYear: 2025, replacementCost: 120000,
    ngayNhap: '2026-01-01', majorId: 'IT', majorName: 'CNTT', copyStatus: 'Có sẵn',
  }));
  assert.deepEqual(await apiRequest('/books'), {
    TenSach: 'Demo', NhaXuatBan: 'UIT', NamXuatBan: 2025, TriGia: 120000,
    NgayNhap: '2026-01-01', MaNganh: 'IT', TenNganh: 'CNTT', TinhTrang: 'Có sẵn',
  });
});

test('all admin menu entries support direct links and reload', () => {
  for (const item of NAV_ITEMS.filter(i => i.roles.includes('ADMIN'))) {
    assert.deepEqual(parseHashRoute('#/staff/' + item.id), { area: 'workspace', page: item.id });
  }
});
