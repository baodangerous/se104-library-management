import assert from "node:assert/strict";
import test from "node:test";

const BASE = process.env.TEST_API_BASE || "http://localhost:3000/api";

async function api<T = any>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${BASE}${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, data };
}

async function demoLogin(
  role: "ADMIN" | "HEAD_LIBRARIAN" | "LIBRARIAN" | "CATALOGER" | "READER",
) {
  const { status, data } = await api<{ token: string; user: any }>(
    "/auth/demo-login",
    {
      method: "POST",
      body: { role },
    },
  );
  assert.equal(status, 200, `Demo login ${role} failed`);
  return data;
}

test("RBAC: 4 roles enforce strict module & hierarchy boundaries", async () => {
  const admin = await demoLogin("ADMIN");
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");
  const reader = await demoLogin("READER");

  // 1. ADMIN sees all 4 roles and can access backup
  const adminAcc = await api<any[]>("/taikhoan", { token: admin.token });
  assert.equal(adminAcc.status, 200);
  const adminRoles = new Set(adminAcc.data.map((a) => a.VaiTro));
  assert.ok(adminRoles.has("ADMIN"));
  assert.ok(adminRoles.has("HEAD_LIBRARIAN"));
  assert.ok(adminRoles.has("LIBRARIAN"));
  assert.ok(adminRoles.has("READER"));

  const adminBackup = await api("/hethong/backup", { token: admin.token });
  assert.equal(adminBackup.status, 200);

  // 2. HEAD_LIBRARIAN sees only LIBRARIAN & READER, cannot touch ADMIN/HEAD or backup
  const headAcc = await api<any[]>("/taikhoan", { token: head.token });
  assert.equal(headAcc.status, 200);
  assert.ok(
    headAcc.data.every(
      (a) => a.VaiTro === "LIBRARIAN" || a.VaiTro === "READER",
    ),
  );

  const headCreateAdmin = await api("/taikhoan", {
    method: "POST",
    token: head.token,
    body: {
      TenDangNhap: `unauth_admin_${Date.now()}`,
      MatKhau: "TestPass123",
      HoTen: "Unauthorized Admin",
      VaiTro: "ADMIN",
    },
  });
  assert.equal(headCreateAdmin.status, 403);

  const headBackup = await api("/hethong/backup", { token: head.token });
  assert.equal(headBackup.status, 403);

  const headAudit = await api("/nhatky?limit=10", { token: head.token });
  assert.equal(headAudit.status, 200);

  // 3. LIBRARIAN cannot access accounts, audit, regulations, news CUD, or delete books
  assert.equal((await api("/taikhoan", { token: lib.token })).status, 403);
  assert.equal((await api("/nhatky", { token: lib.token })).status, 403);
  assert.equal(
    (
      await api("/tintuc", {
        method: "POST",
        token: lib.token,
        body: { tieuDe: "Test", tomTat: "Test 123" },
      })
    ).status,
    403,
  );
  assert.equal(
    (await api("/sach/S001", { method: "DELETE", token: lib.token })).status,
    403,
  );

  // 4. READER is blocked from all staff/admin endpoints
  assert.equal((await api("/docgia", { token: reader.token })).status, 403);
  assert.equal((await api("/taikhoan", { token: reader.token })).status, 403);
  assert.equal(
    (await api("/sach", { method: "POST", token: reader.token, body: {} }))
      .status,
    403,
  );
  assert.equal(
    (await api("/reader/profile", { token: reader.token })).status,
    200,
  );
});

test("DB Sync: SACH <-> TACGIA <-> SACH_TACGIA & delete guard", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");
  const uniqueAuthor = `Tác giả Test ${Date.now()}`;

  // LIBRARIAN creates book with new author
  const createdBook = await api<any>("/sach", {
    method: "POST",
    token: lib.token,
    body: {
      TenSach: `Sách Kiểm Thử Đồng Bộ ${Date.now()}`,
      MaTheLoai: "A",
      NamXuatBan: 2026,
      NhaXuatBan: "NXB ĐHQG-HCM",
      TriGia: 150000,
      TacGiaList: [uniqueAuthor],
    },
  });
  assert.equal(createdBook.status, 201);
  const maSach = createdBook.data.MaSach;

  // Verify author appears in /tacgia with SoLuongSach = 1
  const authors = await api<any[]>("/tacgia", { token: lib.token });
  const authorRow = authors.data.find((a) => a.TenTacGia === uniqueAuthor);
  assert.ok(authorRow, "Author must be synced into TACGIA");
  assert.equal(authorRow.SoLuongSach, 1);

  // LIBRARIAN cannot edit or delete author (403)
  assert.equal(
    (
      await api(`/tacgia/${authorRow.MaTacGia}`, {
        method: "DELETE",
        token: lib.token,
      })
    ).status,
    403,
  );

  // HEAD_LIBRARIAN cannot delete author while still linked to a book (400)
  assert.equal(
    (
      await api(`/tacgia/${authorRow.MaTacGia}`, {
        method: "DELETE",
        token: head.token,
      })
    ).status,
    400,
  );

  // HEAD_LIBRARIAN deletes book -> then deletes author cleanly
  assert.equal(
    (await api(`/sach/${maSach}`, { method: "DELETE", token: head.token }))
      .status,
    200,
  );
  assert.equal(
    (
      await api(`/tacgia/${authorRow.MaTacGia}`, {
        method: "DELETE",
        token: head.token,
      })
    ).status,
    200,
  );
});

test("DB Sync: PORTAL_TINTUC <-> public portal-bundle <-> audit log", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const title = `Tin kiểm thử đồng bộ ${Date.now()}`;

  const created = await api<any>("/tintuc", {
    method: "POST",
    token: head.token,
    body: {
      tieuDe: title,
      chuyenMuc: "Sự kiện UIT",
      ngayDang: "23/11/2026",
      tomTat: "Nội dung kiểm thử đồng bộ giữa trang quản trị và Portal.",
    },
  });
  assert.equal(created.status, 201);
  const newsId = created.data.id;

  // Appears in public portal-bundle
  const bundle = await api<any>("/public/portal-bundle");
  assert.equal(bundle.status, 200);
  assert.ok(
    bundle.data.news.some((n: any) => n.id === newsId && n.tieuDe === title),
  );

  // Appears in audit log
  const audit = await api<any[]>("/nhatky?limit=10", { token: head.token });
  assert.ok(
    audit.data.some(
      (log) => log.HanhDong === "DANG_TIN_TUC" && log.ChiTiet.includes(title),
    ),
  );

  // Update & delete cleanly
  const updated = await api<any>(`/tintuc/${newsId}`, {
    method: "PUT",
    token: head.token,
    body: { tieuDe: `${title} (Đã sửa)` },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.tieuDe, `${title} (Đã sửa)`);

  assert.equal(
    (await api(`/tintuc/${newsId}`, { method: "DELETE", token: head.token }))
      .status,
    200,
  );
  const afterDel = await api<any[]>("/public/tintuc");
  assert.ok(!afterDel.data.some((n) => n.id === newsId));
});

test("DB Sync: HEAD_LIBRARIAN creates READER account -> login -> lock -> delete", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const readers = await api<any[]>("/docgia", { token: head.token });
  assert.ok(readers.data.length > 0);
  const targetReader = readers.data[0];

  const username = `sv_test_${Date.now()}@gm.uit.edu.vn`;
  const password = "UitTestPassword!1";

  const created = await api<any>("/taikhoan", {
    method: "POST",
    token: head.token,
    body: {
      TenDangNhap: username,
      MatKhau: password,
      HoTen: "Sinh viên Test Đồng Bộ",
      VaiTro: "READER",
      MaDocGia: targetReader.MaDocGia,
    },
  });
  assert.equal(created.status, 201);
  const accId = created.data.MaTaiKhoan;

  // Login with newly created account & check /reader/profile sync
  const loginRes = await api<{ token: string; user: any }>("/auth/login", {
    method: "POST",
    body: { TenDangNhap: username, MatKhau: password },
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.data.user.MaDocGia, targetReader.MaDocGia);

  const profileRes = await api<any>("/reader/profile", {
    token: loginRes.data.token,
  });
  assert.equal(profileRes.status, 200);
  assert.equal(profileRes.data.docGia.MaDocGia, targetReader.MaDocGia);

  // Lock account -> login must fail with 403
  const lockRes = await api<any>(`/taikhoan/${accId}`, {
    method: "PUT",
    token: head.token,
    body: { TrangThai: "LOCKED" },
  });
  assert.equal(lockRes.status, 200);
  assert.equal(lockRes.data.TrangThai, "LOCKED");

  const lockedLogin = await api("/auth/login", {
    method: "POST",
    body: { TenDangNhap: username, MatKhau: password },
  });
  assert.equal(lockedLogin.status, 403);

  // Cleanup account
  assert.equal(
    (await api(`/taikhoan/${accId}`, { method: "DELETE", token: head.token }))
      .status,
    200,
  );
});

test("DB Sync: Borrow & Return updates SACH.TinhTrang in real time", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");

  // Create isolated test book so we never mutate seeded circulation history
  const bookRes = await api<any>("/sach", {
    method: "POST",
    token: lib.token,
    body: {
      TenSach: `Sách Test Mượn Trả ${Date.now()}`,
      MaTheLoai: "A",
      NamXuatBan: 2026,
      NhaXuatBan: "NXB ĐHQG-HCM",
      TriGia: 100000,
      TacGiaList: ["Nguyễn Văn Test"],
    },
  });
  assert.equal(bookRes.status, 201);
  const maSach = bookRes.data.MaSach;
  assert.equal(bookRes.data.TinhTrang, "Có sẵn");

  // Find an active reader with no overdue / low active loans
  const readers = await api<any[]>("/docgia", { token: lib.token });
  const activeReader =
    readers.data.find(
      (r) => (r.SoSachDangMuon ?? 0) === 0 && (r.TongNo ?? 0) === 0,
    ) || readers.data[0];

  const today = new Date().toISOString().slice(0, 10);
  const loanRes = await api<any>("/phieumuon", {
    method: "POST",
    token: lib.token,
    body: {
      MaDocGia: activeReader.MaDocGia,
      NgayMuon: today,
      MaSachList: [maSach],
    },
  });
  assert.equal(loanRes.status, 201);

  // Verify book status changed to 'Đang mượn'
  const pubDuring = await api<any[]>(
    `/public/sach?q=${encodeURIComponent(maSach)}`,
  );
  assert.equal(
    pubDuring.data.find((b) => b.MaSach === maSach)?.TinhTrang,
    "Đang mượn",
  );

  // Return the book
  const activeItems = await api<any[]>(
    `/docgia/${activeReader.MaDocGia}/dang-muon`,
    {
      token: lib.token,
    },
  );
  const loanItem = activeItems.data.find((i) => i.MaSach === maSach);
  assert.ok(loanItem, "Borrowed item must appear in dang-muon list");

  const returnRes = await api<any>("/phieutra", {
    method: "POST",
    token: lib.token,
    body: {
      MaDocGia: activeReader.MaDocGia,
      NgayTra: today,
      MaChiTietMuonList: [loanItem.MaChiTietMuon],
    },
  });
  assert.equal(returnRes.status, 201);

  // Verify book status returned to 'Có sẵn'
  const pubAfter = await api<any[]>(
    `/public/sach?q=${encodeURIComponent(maSach)}`,
  );
  assert.equal(
    pubAfter.data.find((b) => b.MaSach === maSach)?.TinhTrang,
    "Có sẵn",
  );

  // Note: book has loan history so DELETE /sach/:id correctly protects audit integrity (400)
  const delAttempt = await api(`/sach/${maSach}`, {
    method: "DELETE",
    token: head.token,
  });
  assert.equal(delAttempt.status, 400);
});

test("Auth & DB Sync: READER changes provisioned password in real SQLite", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const readers = await api<any[]>("/docgia", { token: head.token });
  const targetReader = readers.data[0];

  const username = `sv_pw_${Date.now()}@gm.uit.edu.vn`;
  const initialPw = "InitialPass123";
  const nextPw = "NewCustomPass456";

  const created = await api<any>("/taikhoan", {
    method: "POST",
    token: head.token,
    body: {
      TenDangNhap: username,
      MatKhau: initialPw,
      HoTen: "Sinh viên Đổi Mật Khẩu",
      VaiTro: "READER",
      MaDocGia: targetReader.MaDocGia,
    },
  });
  assert.equal(created.status, 201);
  const accId = created.data.MaTaiKhoan;

  // Login with provisioned password
  const login1 = await api<{ token: string }>("/auth/login", {
    method: "POST",
    body: { TenDangNhap: username, MatKhau: initialPw },
  });
  assert.equal(login1.status, 200);

  // Wrong current password must fail (400)
  const wrongChange = await api("/auth/change-password", {
    method: "POST",
    token: login1.data.token,
    body: {
      MatKhauHienTai: "WrongPass",
      MatKhauMoi: nextPw,
      XacNhanMatKhau: nextPw,
    },
  });
  assert.equal(wrongChange.status, 400);

  // Correct current password updates hash in SQLite (200)
  const okChange = await api("/auth/change-password", {
    method: "POST",
    token: login1.data.token,
    body: {
      MatKhauHienTai: initialPw,
      MatKhauMoi: nextPw,
      XacNhanMatKhau: nextPw,
    },
  });
  assert.equal(okChange.status, 200);

  // Old password rejected (401), new password succeeds (200)
  const oldLogin = await api("/auth/login", {
    method: "POST",
    body: { TenDangNhap: username, MatKhau: initialPw },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await api("/auth/login", {
    method: "POST",
    body: { TenDangNhap: username, MatKhau: nextPw },
  });
  assert.equal(newLogin.status, 200);

  // Cleanup
  assert.equal(
    (await api(`/taikhoan/${accId}`, { method: "DELETE", token: head.token }))
      .status,
    200,
  );
});

test("RBAC 5th Role (CATALOGER) & Permission Separation of Duties", async () => {
  const cataloger = await demoLogin("CATALOGER");
  const admin = await demoLogin("ADMIN");

  // CATALOGER can list physical copies and read permission matrix is blocked (403)
  assert.equal(
    (await api("/ops/copies", { token: cataloger.token })).status,
    200,
  );
  assert.equal(
    (await api("/ops/permissions/matrix", { token: cataloger.token })).status,
    403,
  );
  assert.equal(
    (await api("/taikhoan", { token: cataloger.token })).status,
    403,
  );

  // ADMIN can read matrix, but cannot approve financial adjustments (separation of duties)
  assert.equal(
    (await api("/ops/permissions/matrix", { token: admin.token })).status,
    200,
  );
  const adjAttempt = await api(
    "/ops/finance/adjustments/PDC2026-001/decision",
    {
      method: "POST",
      token: admin.token,
      body: { decision: "Đã duyệt" },
    },
  );
  assert.equal(adjAttempt.status, 403);
});

test("Acquisitions Budget Guard (QĐ37) & 7-Step Transfer Lifecycle (QĐ29)", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");

  // QĐ37: Exceeding plan budget must be rejected (400)
  const overBudget = await api("/ops/acquisitions/orders", {
    method: "POST",
    token: head.token,
    body: {
      MaKeHoach: "KH2026-HK1",
      MaNCC: "NCC01",
      ChiTiet: [
        {
          TenTaiLieuDat: "Expensive AI Cluster Guide",
          SoLuongDat: 1000,
          DonGia: 1000000,
        },
      ],
    },
  });
  assert.equal(overBudget.status, 400);

  // QĐ29: Transfer only moves BANSAO.MaCN upon destination receipt (Đã nhập kho)
  const copiesRes = await api<any[]>("/ops/copies?maCN=CN01", {
    token: lib.token,
  });
  const readyCopy = copiesRes.data.find((c) => c.TinhTrang === "Sẵn sàng");
  assert.ok(readyCopy);

  const trf = await api<{ SoPhieuDC: string }>("/ops/transfers", {
    method: "POST",
    token: lib.token,
    body: { MaBanSao: readyCopy.MaBanSao, ChiNhanhNhan: "CN02" },
  });
  assert.equal(trf.status, 201);
  const soPhieu = trf.data.SoPhieuDC;

  // Librarian cannot approve (403)
  assert.equal(
    (
      await api(`/ops/transfers/${soPhieu}/transition`, {
        method: "POST",
        token: lib.token,
        body: { nextStatus: "Đã duyệt" },
      })
    ).status,
    403,
  );

  // Head Librarian approves -> Librarian dispatches -> Copy still at CN01
  assert.equal(
    (
      await api(`/ops/transfers/${soPhieu}/transition`, {
        method: "POST",
        token: head.token,
        body: { nextStatus: "Đã duyệt" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api(`/ops/transfers/${soPhieu}/transition`, {
        method: "POST",
        token: lib.token,
        body: { nextStatus: "Đã xuất kho" },
      })
    ).status,
    200,
  );
  const midCopy = (
    await api<any[]>(`/ops/copies?q=${readyCopy.MaBanSao}`, {
      token: lib.token,
    })
  ).data[0];
  assert.equal(midCopy.MaCN, "CN01");

  // Destination confirms receipt -> Copy moves to CN02
  assert.equal(
    (
      await api(`/ops/transfers/${soPhieu}/transition`, {
        method: "POST",
        token: lib.token,
        body: { nextStatus: "Đã nhập kho" },
      })
    ).status,
    200,
  );
  const doneCopy = (
    await api<any[]>(`/ops/copies?q=${readyCopy.MaBanSao}`, {
      token: lib.token,
    })
  ).data[0];
  assert.equal(doneCopy.MaCN, "CN02");

  // Restore copy back to CN01 so DB remains clean
  const trfBack = await api<{ SoPhieuDC: string }>("/ops/transfers", {
    method: "POST",
    token: lib.token,
    body: { MaBanSao: readyCopy.MaBanSao, ChiNhanhNhan: "CN01" },
  });
  await api(`/ops/transfers/${trfBack.data.SoPhieuDC}/transition`, {
    method: "POST",
    token: head.token,
    body: { nextStatus: "Đã duyệt" },
  });
  await api(`/ops/transfers/${trfBack.data.SoPhieuDC}/transition`, {
    method: "POST",
    token: lib.token,
    body: { nextStatus: "Đã xuất kho" },
  });
  await api(`/ops/transfers/${trfBack.data.SoPhieuDC}/transition`, {
    method: "POST",
    token: lib.token,
    body: { nextStatus: "Đã nhập kho" },
  });
});

test("Inventory Discrepancy Approval, Online Pay Idempotency & Reconciliation", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");

  // Create & approve inventory session
  const inv = await api<{ MaBBKK: string }>("/ops/inventory", {
    method: "POST",
    token: lib.token,
    body: { MaCN: "CN01", ChiTiet: [{ MaSach: "S001", SoLuongThucTe: 1 }] },
  });
  assert.equal(inv.status, 201);
  assert.equal(
    (
      await api(`/ops/inventory/${inv.data.MaBBKK}/approve`, {
        method: "POST",
        token: head.token,
      })
    ).status,
    200,
  );

  // Finance reconciliation & adjustment slip
  const rec = await api<any>("/ops/finance/reconcile", { token: head.token });
  assert.equal(rec.status, 200);
  assert.equal(typeof rec.data.netReconciled, "number");

  // Duplicate gateway transaction ID must fail with 409 (TC36-02)
  const txId = `VNPAY-TEST-${Date.now()}`;
  const pay1 = await api("/ops/finance/online-pay", {
    method: "POST",
    token: lib.token,
    body: {
      MaDocGia: "DG002",
      KenhThanhToan: "VNPay",
      SoTien: 500,
      MaGD_CongThanhToan: txId,
    },
  });
  if (pay1.status === 201) {
    const payDup = await api("/ops/finance/online-pay", {
      method: "POST",
      token: lib.token,
      body: {
        MaDocGia: "DG002",
        KenhThanhToan: "VNPay",
        SoTien: 500,
        MaGD_CongThanhToan: txId,
      },
    });
    assert.equal(payDup.status, 409);
  }
});

test("E2E All 5 Roles & Permissions: Every role executes its full workflows without branch limits", async () => {
  const admin = await demoLogin("ADMIN");
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");
  const cataloger = await demoLogin("CATALOGER");
  const reader = await demoLogin("READER");

  // 1. READER: profile, card renew, report lost card, review book, quota override request
  const readerProfile = await api<{ docGia: { MaDocGia: string } }>(
    "/reader/profile",
    { token: reader.token },
  );
  assert.equal(readerProfile.status, 200);
  const maDG = readerProfile.data.docGia.MaDocGia;

  assert.equal(
    (
      await api(`/ops/cards/${maDG}/report-lost`, {
        method: "POST",
        token: reader.token,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await api("/ops/books/S001/reviews", {
        method: "POST",
        token: reader.token,
        body: { SoSao: 5, NoiDung: "Kiểm thử đánh giá tài liệu E2E" },
      })
    ).status,
    201,
  );
  const ovReq = await api<{ MaNgoaiLe: string }>("/ops/overrides", {
    method: "POST",
    token: reader.token,
    body: {
      MaDocGia: maDG,
      SoLuongThem: 2,
      LyDo: "Nghiên cứu đồ án",
      HanApDung: "2026-12-31",
    },
  });
  assert.equal(ovReq.status, 201);

  // 2. CATALOGER: create physical copies at BOTH CN01 and CN02 (no branch restriction!), create supplier, PO, receive
  const createdCopyRes = await api<{ created: string[] }>("/ops/copies", {
    method: "POST",
    token: cataloger.token,
    body: { MaSach: "S002", MaCN: "CN02", SoLuong: 1 },
  });
  assert.equal(createdCopyRes.status, 201);
  const createdCopyId = createdCopyRes.data.created[0];
  assert.ok(createdCopyId);

  const supRes = await api<{ MaNCC: string }>("/ops/acquisitions/suppliers", {
    method: "POST",
    token: cataloger.token,
    body: { TenNCC: `NCC Test ${Date.now()}`, SDT: "0909123456" },
  });
  assert.equal(supRes.status, 201);

  const orderRes = await api<{ MaDonDatMua: string }>(
    "/ops/acquisitions/orders",
    {
      method: "POST",
      token: cataloger.token,
      body: {
        MaKeHoach: "KH2026-HK1",
        MaNCC: supRes.data.MaNCC,
        ChiTiet: [
          { TenTaiLieuDat: "E2E Test Book", SoLuongDat: 2, DonGia: 100000 },
        ],
      },
    },
  );
  assert.equal(orderRes.status, 201);
  assert.equal(
    (
      await api("/ops/acquisitions/receive", {
        method: "POST",
        token: cataloger.token,
        body: {
          MaDonDatMua: orderRes.data.MaDonDatMua,
          SoLuongThucNhan: 2,
          TinhTrangHang: "Đạt",
        },
      })
    ).status,
    201,
  );

  // 3. LIBRARIAN: reports, lock card, propose disposal, create financial adjustment
  assert.equal((await api("/baocao/bm71", { token: lib.token })).status, 200);
  assert.equal((await api("/baocao/bm72", { token: lib.token })).status, 200);
  const disp = await api<{ SoPhieuTL: string }>("/ops/disposals", {
    method: "POST",
    token: lib.token,
    body: { MaBanSao: createdCopyId, LyDo: "Kiểm thử thanh lý E2E" },
  });
  assert.equal(disp.status, 201);
  const adj = await api<{ MaPhieuDieuChinh: string }>(
    "/ops/finance/adjustments",
    {
      method: "POST",
      token: lib.token,
      body: {
        LoaiChungTu: "PhieuPhat",
        MaChungTuGoc: "PTH001",
        SoTienDieuChinh: 0,
        LyDo: "Kiểm thử đối soát",
      },
    },
  );
  assert.equal(adj.status, 201);

  // 4. HEAD_LIBRARIAN: approve override, disposal, financial adjustment, view audit log & config history
  assert.equal(
    (
      await api(`/ops/overrides/${ovReq.data.MaNgoaiLe}/decision`, {
        method: "POST",
        token: head.token,
        body: { decision: "Đã duyệt" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api(`/ops/disposals/${disp.data.SoPhieuTL}/decision`, {
        method: "POST",
        token: head.token,
        body: { decision: "Đã duyệt" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api(
        `/ops/finance/adjustments/${adj.data.MaPhieuDieuChinh}/decision`,
        {
          method: "POST",
          token: head.token,
          body: { decision: "Đã duyệt" },
        },
      )
    ).status,
    200,
  );
  assert.equal(
    (await api("/ops/regulations/history", { token: head.token })).status,
    200,
  );
  assert.equal((await api("/nhatky", { token: head.token })).status, 200);

  // 5. ADMIN: toggle permission matrix, manage branches, download SQLite backup
  assert.equal(
    (
      await api("/ops/permissions/role", {
        method: "PUT",
        token: admin.token,
        body: { MaVaiTro: "CATALOGER", MaQuyen: "CATALOG_EDIT", enabled: true },
      })
    ).status,
    200,
  );
  assert.equal(
    (await api("/ops/branches", { token: admin.token })).status,
    200,
  );
  assert.equal(
    (await api("/hethong/backup", { token: admin.token })).status,
    200,
  );
});

test("Student -> Librarian Workflow: Room Booking Approval & Book Request Sync", async () => {
  const lib = await demoLogin("LIBRARIAN");
  const futureDate = "2026-12-28";

  // 1. Student books room -> starts as 'Chờ duyệt'
  const booked = await api<{ MaDatPhong: string; TrangThai: string }>(
    "/public/datphong",
    {
      method: "POST",
      body: {
        MaPhong: "P201",
        NguoiDat: "Sinh viên Test E2E",
        MaSoSV: "23520999",
        Email: "23520999@gm.uit.edu.vn",
        NgayDat: futureDate,
        KhungGio: "14:00 - 16:00",
        MucDich: "Ôn thi cuối kỳ",
      },
    },
  );
  assert.equal(booked.status, 201);
  assert.equal(booked.data.TrangThai, "Chờ duyệt");

  // 2. Librarian sees it in list & approves ('Đã xác nhận')
  const listRes = await api<Array<{ MaDatPhong: string; TrangThai: string }>>(
    "/public/datphong",
    {
      token: lib.token,
    },
  );
  const found = listRes.data.find(
    (b) => b.MaDatPhong === booked.data.MaDatPhong,
  );
  assert.ok(found);
  assert.equal(found.TrangThai, "Chờ duyệt");

  const approveRes = await api<{ TrangThai: string }>(
    `/datphong/${booked.data.MaDatPhong}/status`,
    {
      method: "PATCH",
      token: lib.token,
      body: { TrangThai: "Đã xác nhận" },
    },
  );
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.TrangThai, "Đã xác nhận");

  // Cleanup booking
  await api(`/datphong/${booked.data.MaDatPhong}/status`, {
    method: "PATCH",
    token: lib.token,
    body: { TrangThai: "Đã hủy" },
  });

  // 3. Student suggests book -> Librarian approves ('Đã duyệt mua' -> 'Đã bổ sung')
  const reqBook = await api<{ MaYeuCau: string; TrangThai: string }>(
    "/public/yeucausach",
    {
      method: "POST",
      body: {
        TenTaiLieu: "Clean Architecture E2E",
        TacGia: "Robert C. Martin",
        MaNganh: "KTPM",
        NguoiGui: "Sinh viên Test E2E",
        Email: "23520999@gm.uit.edu.vn",
        LyDo: "Phục vụ SE104",
      },
    },
  );
  assert.equal(reqBook.status, 201);
  assert.equal(reqBook.data.TrangThai, "Đang tiếp nhận");

  assert.equal(
    (
      await api(`/yeucausach/${reqBook.data.MaYeuCau}/status`, {
        method: "PATCH",
        token: lib.token,
        body: { TrangThai: "Đã duyệt mua" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api(`/yeucausach/${reqBook.data.MaYeuCau}/status`, {
        method: "PATCH",
        token: lib.token,
        body: { TrangThai: "Đã bổ sung" },
      })
    ).status,
    200,
  );
});

test("Multi-User Concurrency, Healthcheck, Auth Guards & Negative Validation", async () => {
  // 1. Healthcheck endpoint for production load balancers / deploy
  const health = await api<{ ok: boolean; status: string; db: string }>(
    "/health",
  );
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.status, "UP");
  assert.equal(health.data.db, "sqlite");

  // 2. Unauthenticated requests to protected endpoints must return 401
  assert.equal((await api("/docgia")).status, 401);
  assert.equal((await api("/taikhoan")).status, 401);
  assert.equal(
    (await api("/ops/transfers", { method: "POST", body: {} })).status,
    401,
  );
  assert.equal((await api("/hethong/backup")).status, 401);

  // 3. Concurrent double-booking race condition: 2 students request the exact same room/date/slot at once
  const raceDate = "2026-12-29";
  const [b1, b2] = await Promise.all([
    api<{ MaDatPhong?: string }>("/public/datphong", {
      method: "POST",
      body: {
        MaPhong: "P202",
        NguoiDat: "SV Race 1",
        MaSoSV: "23520001",
        Email: "23520001@gm.uit.edu.vn",
        NgayDat: raceDate,
        KhungGio: "08:00 - 10:00",
        MucDich: "Test race 1",
      },
    }),
    api<{ MaDatPhong?: string }>("/public/datphong", {
      method: "POST",
      body: {
        MaPhong: "P202",
        NguoiDat: "SV Race 2",
        MaSoSV: "23520002",
        Email: "23520002@gm.uit.edu.vn",
        NgayDat: raceDate,
        KhungGio: "08:00 - 10:00",
        MucDich: "Test race 2",
      },
    }),
  ]);
  const statuses = [b1.status, b2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  // Cleanup the winning booking
  const winnerId = b1.status === 201 ? b1.data.MaDatPhong : b2.data.MaDatPhong;
  if (winnerId) {
    const lib = await demoLogin("LIBRARIAN");
    await api(`/datphong/${winnerId}/status`, {
      method: "PATCH",
      token: lib.token,
      body: { TrangThai: "Đã hủy" },
    });
  }

  // 4. Cross-reader isolation: READER cannot renew/pay for another reader's card
  const reader = await demoLogin("READER");
  assert.equal(
    (
      await api("/ops/cards/DG002/renew", {
        method: "POST",
        token: reader.token,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api("/ops/cards/DG002/report-lost", {
        method: "POST",
        token: reader.token,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api("/ops/finance/online-pay", {
        method: "POST",
        token: reader.token,
        body: {
          MaDocGia: "DG002",
          KenhThanhToan: "VNPay",
          SoTien: 1000,
          MaGD_CongThanhToan: `X-${Date.now()}`,
        },
      })
    ).status,
    403,
  );
});

test("Data Sync: New Book -> BANSAO, Borrow/Return -> BANSAO + LICHSUTRANGTHAIBANSAO, Concurrent Borrow Guard", async () => {
  const lib = await demoLogin("LIBRARIAN");
  const cataloger = await demoLogin("CATALOGER");

  // 1. New book automatically creates BS-{MaSach}-01 in BANSAO
  const createdBook = await api<{ MaSach: string }>("/sach", {
    method: "POST",
    token: cataloger.token,
    body: {
      TenSach: `Data Sync Book ${Date.now()}`,
      MaTheLoai: "A",
      NamXuatBan: 2025,
      NhaXuatBan: "NXB UIT",
      TriGia: 120000,
      TacGiaList: ["TS. Nguyễn Văn Sync"],
    },
  });
  assert.equal(createdBook.status, 201);
  const maSach = createdBook.data.MaSach;
  const copyId = `BS-${maSach}-01`;

  const copiesAfterCreate = await api<
    Array<{ MaBanSao: string; TinhTrang: string }>
  >(`/ops/copies?maSach=${maSach}`, { token: lib.token });
  assert.ok(
    copiesAfterCreate.data.some(
      (c) => c.MaBanSao === copyId && c.TinhTrang === "Sẵn sàng",
    ),
  );

  // 2. Concurrent double-borrow race: 2 simultaneous borrows for the same book -> strictly 1 succeeds
  const [l1, l2] = await Promise.all([
    api("/phieumuon", {
      method: "POST",
      token: lib.token,
      body: { MaDocGia: "DG005", MaSachList: [maSach] },
    }),
    api("/phieumuon", {
      method: "POST",
      token: lib.token,
      body: { MaDocGia: "DG006", MaSachList: [maSach] },
    }),
  ]);
  assert.deepEqual([l1.status, l2.status].sort(), [201, 400]);

  // 3. Copy status synced to 'Đang mượn' and history logged
  const copiesBorrowed = await api<
    Array<{ MaBanSao: string; TinhTrang: string }>
  >(`/ops/copies?maSach=${maSach}`, { token: lib.token });
  assert.equal(
    copiesBorrowed.data.find((c) => c.MaBanSao === copyId)?.TinhTrang,
    "Đang mượn",
  );
  const histRes = await api<Array<{ TrangThaiMoi: string }>>(
    `/ops/copies/${copyId}/history`,
    {
      token: lib.token,
    },
  );
  assert.ok(histRes.data.some((h) => h.TrangThaiMoi === "Đang mượn"));

  // 4. Return book -> copy returns to 'Sẵn sàng'
  const winnerReader = l1.status === 201 ? "DG005" : "DG006";
  const activeLoans = await api<
    Array<{ MaChiTietMuon: number; MaSach: string }>
  >(`/docgia/${winnerReader}/dang-muon`, { token: lib.token });
  const targetDetail = activeLoans.data.find((d) => d.MaSach === maSach);
  assert.ok(targetDetail);
  assert.equal(
    (
      await api("/phieutra", {
        method: "POST",
        token: lib.token,
        body: {
          MaDocGia: winnerReader,
          MaChiTietMuonList: [targetDetail.MaChiTietMuon],
        },
      })
    ).status,
    201,
  );
  const copiesReturned = await api<
    Array<{ MaBanSao: string; TinhTrang: string }>
  >(`/ops/copies?maSach=${maSach}`, { token: lib.token });
  assert.equal(
    copiesReturned.data.find((c) => c.MaBanSao === copyId)?.TinhTrang,
    "Sẵn sàng",
  );
});

test("Full CRUD (Create/Read/Update/Delete) + Read/Write/Approve RBAC Matrix across all 5 roles", async () => {
  const admin = await demoLogin("ADMIN");
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");
  const cataloger = await demoLogin("CATALOGER");
  const reader = await demoLogin("READER");

  // 1. THELOAI CRUD + Referential Integrity
  const catCode = `T${String(Date.now()).slice(-4)}`;
  assert.equal(
    (
      await api("/theloai", {
        method: "POST",
        token: lib.token,
        body: { MaTheLoai: catCode, TenTheLoai: "Chặn Thủ thư" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api("/theloai", {
        method: "POST",
        token: head.token,
        body: { MaTheLoai: catCode, TenTheLoai: "Thể loại Test CRUD" },
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await api(`/theloai/${catCode}`, {
        method: "PUT",
        token: head.token,
        body: { TenTheLoai: "Thể loại Updated" },
      })
    ).status,
    200,
  );
  assert.equal(
    (await api(`/theloai/${catCode}`, { method: "DELETE", token: head.token }))
      .status,
    200,
  );
  // Deleting category in use ('A') must fail (400)
  assert.equal(
    (await api("/theloai/A", { method: "DELETE", token: head.token })).status,
    400,
  );

  // 2. SACH CRUD (Create -> Update -> Delete unused; Librarian cannot delete)
  const bookRes = await api<{ MaSach: string }>("/sach", {
    method: "POST",
    token: cataloger.token,
    body: {
      TenSach: `CRUD Book ${Date.now()}`,
      MaTheLoai: "A",
      NamXuatBan: 2025,
      NhaXuatBan: "NXB UIT",
      TriGia: 90000,
      TacGiaList: ["Tác giả CRUD"],
    },
  });
  assert.equal(bookRes.status, 201);
  const newBookId = bookRes.data.MaSach;
  assert.equal(
    (
      await api(`/sach/${newBookId}`, {
        method: "PUT",
        token: cataloger.token,
        body: {
          TenSach: "CRUD Book Updated",
          MaTheLoai: "A",
          NamXuatBan: 2025,
          NhaXuatBan: "NXB UIT",
          TriGia: 95000,
          TacGiaList: ["Tác giả CRUD"],
        },
      })
    ).status,
    200,
  );
  assert.equal(
    (await api(`/sach/${newBookId}`, { method: "DELETE", token: lib.token }))
      .status,
    403,
  );
  assert.equal(
    (await api(`/sach/${newBookId}`, { method: "DELETE", token: head.token }))
      .status,
    200,
  );

  // 3. DOCGIA CRUD (Librarian creates, updates, deletes unused; Reader & Cataloger blocked)
  assert.equal(
    (
      await api("/docgia", {
        method: "POST",
        token: cataloger.token,
        body: {
          HoTen: "Blocked",
          MaLoaiDocGia: "X",
          NgaySinh: "2004-01-01",
          DiaChi: "HCM",
          Email: `b_${Date.now()}@uit.edu.vn`,
        },
      })
    ).status,
    403,
  );
  const dgRes = await api<{ MaDocGia: string }>("/docgia", {
    method: "POST",
    token: lib.token,
    body: {
      HoTen: "Độc giả CRUD Test",
      MaLoaiDocGia: "X",
      NgaySinh: "2004-05-10",
      DiaChi: "Thủ Đức",
      Email: `crud_${Date.now()}@gm.uit.edu.vn`,
    },
  });
  assert.equal(dgRes.status, 201);
  const maDG = dgRes.data.MaDocGia;
  assert.equal(
    (
      await api(`/docgia/${maDG}`, {
        method: "PUT",
        token: lib.token,
        body: {
          HoTen: "Độc giả CRUD Updated",
          MaLoaiDocGia: "X",
          NgaySinh: "2004-05-10",
          DiaChi: "Q.1, TP.HCM",
          Email: `crud_upd_${Date.now()}@gm.uit.edu.vn`,
        },
      })
    ).status,
    200,
  );
  assert.equal(
    (await api(`/docgia/${maDG}`, { method: "DELETE", token: lib.token }))
      .status,
    200,
  );

  // 4. TAIKHOAN Hierarchy & Read/Write/Approve Boundaries
  const catAcc = await api<{ MaTaiKhoan: number }>("/taikhoan", {
    method: "POST",
    token: head.token,
    body: {
      TenDangNhap: `cat_${Date.now()}@uit.edu.vn`,
      MatKhau: "Uit@2026",
      HoTen: "Biên mục viên Test",
      VaiTro: "CATALOGER",
    },
  });
  assert.equal(catAcc.status, 201);
  assert.equal(
    (
      await api(`/taikhoan/${catAcc.data.MaTaiKhoan}`, {
        method: "PUT",
        token: head.token,
        body: { HoTen: "Biên mục Updated", TrangThai: "LOCKED" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api(`/taikhoan/${catAcc.data.MaTaiKhoan}`, {
        method: "DELETE",
        token: head.token,
      })
    ).status,
    200,
  );

  // Self-delete & cross-privilege escalation checks
  assert.equal(
    (
      await api(`/taikhoan/${admin.user.MaTaiKhoan}`, {
        method: "DELETE",
        token: admin.token,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await api(`/taikhoan/${admin.user.MaTaiKhoan}`, {
        method: "DELETE",
        token: head.token,
      })
    ).status,
    403,
  );
  assert.equal(
    (await api("/hethong/backup", { token: head.token })).status,
    403,
  );
  assert.equal((await api("/docgia", { token: reader.token })).status, 403);
  assert.equal((await api("/nhatky", { token: lib.token })).status, 403);
});

test("Portal Features DB Sync: Course Reserves, Citations/MARC21, DRM Sessions, Notifications & OpenAlex", async () => {
  const cataloger = await demoLogin("CATALOGER");
  const head = await demoLogin("HEAD_LIBRARIAN");
  const reader = await demoLogin("READER");

  // 1. Course Reserves (MONHOC + SACH_MONHOC)
  const coursesRes =
    await api<Array<{ MaMon: string; SoTaiLieu: number }>>("/public/courses");
  assert.equal(coursesRes.status, 200);
  assert.ok(coursesRes.data.some((c) => c.MaMon === "SE104"));

  assert.equal(
    (
      await api("/ops/courses/link", {
        method: "POST",
        token: cataloger.token,
        body: { MaSach: "S002", MaMon: "SE104", BatBuoc: true },
      })
    ).status,
    201,
  );
  const extras = await api<{ courses: Array<{ MaMon: string }> }>(
    "/ops/books/S002/extras",
  );
  assert.ok(extras.data.courses.some((c) => c.MaMon === "SE104"));
  assert.equal(
    (
      await api("/ops/courses/link?maSach=S002&maMon=SE104", {
        method: "DELETE",
        token: cataloger.token,
      })
    ).status,
    200,
  );

  // 2. Citations & MARC21 / Dublin Core Export
  for (const fmt of ["bibtex", "ieee", "apa", "marc21", "dublincore"]) {
    const exp = await api<{ format: string; content: string }>(
      `/public/books/S001/export?format=${fmt}`,
    );
    assert.equal(exp.status, 200);
    assert.equal(exp.data.format, fmt);
    assert.ok(exp.data.content.length > 20);
  }

  // 3. Digital Resource DRM Session (TAINGUYENSO + LUOTDOCSO)
  const drm = await api<{ MaTNS: string; Watermark: string; HanDRM: string }>(
    "/ops/books/S001/digital-open",
    {
      method: "POST",
      token: reader.token,
    },
  );
  assert.equal(drm.status, 201);
  assert.ok(drm.data.Watermark.includes("UIT-DRM"));

  // 4. Proactive Notifications (THONGBAO) generated by HEAD_LIBRARIAN override approval
  const ov = await api<{ MaNgoaiLe: string }>("/ops/overrides", {
    method: "POST",
    token: reader.token,
    body: {
      MaDocGia: "DG001",
      SoLuongThem: 1,
      LyDo: "Test Notification Sync",
      HanApDung: "2026-12-31",
    },
  });
  assert.equal(ov.status, 201);
  assert.equal(
    (
      await api(`/ops/overrides/${ov.data.MaNgoaiLe}/decision`, {
        method: "POST",
        token: head.token,
        body: { decision: "Đã duyệt" },
      })
    ).status,
    200,
  );

  const notifsBefore = await api<{
    unreadCount: number;
    items: Array<{ MaTB: number; LoaiTB: string }>;
  }>("/notifications", { token: reader.token });
  assert.equal(notifsBefore.status, 200);
  assert.ok(notifsBefore.data.unreadCount >= 1);
  assert.ok(notifsBefore.data.items.some((n) => n.LoaiTB === "Ngoại lệ mượn"));

  assert.equal(
    (
      await api("/notifications/read-all", {
        method: "POST",
        token: reader.token,
      })
    ).status,
    200,
  );
  const notifsAfter = await api<{ unreadCount: number }>("/notifications", {
    token: reader.token,
  });
  assert.equal(notifsAfter.data.unreadCount, 0);

  // 5. Federated OpenAlex Scholar Search
  const scholar = await api<{ source: string; results: unknown[] }>(
    "/public/scholar-search?q=software+engineering",
  );
  assert.equal(scholar.status, 200);
  assert.ok(Array.isArray(scholar.data.results));
});

test("DBMS & Multi-Thread Concurrency: WAL Pragmas, Indexes, Concurrent Fine Payment & Budget Race Guards", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");

  // 1. Verify SQLite WAL mode, busy_timeout >= 5000, foreign_keys = 1, and indexes
  const health = await api<{
    pragmas: {
      journalMode: string;
      busyTimeout: number;
      foreignKeys: number;
      indexCount: number;
    };
  }>("/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.pragmas.journalMode, "wal");
  assert.ok(health.data.pragmas.busyTimeout >= 5000);
  assert.equal(health.data.pragmas.foreignKeys, 1);
  assert.ok(health.data.pragmas.indexCount >= 8);

  // 2. Concurrent Acquisitions Budget Race (QĐ37):
  // Create a plan with 1,000,000 budget, then fire 2 simultaneous orders of 600,000 each -> strictly 1 succeeds (201) and 1 fails (400)
  const planRes = await api<{ MaKeHoach: string }>("/ops/acquisitions/plans", {
    method: "POST",
    token: head.token,
    body: {
      TenKeHoach: `Concurrency Plan ${Date.now()}`,
      NganSach: 1000000,
      NgayBatDau: "2026-11-26",
    },
  });
  assert.equal(planRes.status, 201);
  const maKH = planRes.data.MaKeHoach;

  const [o1, o2] = await Promise.all([
    api("/ops/acquisitions/orders", {
      method: "POST",
      token: head.token,
      body: {
        MaKeHoach: maKH,
        MaNCC: "NCC01",
        ChiTiet: [
          { TenTaiLieuDat: "Race Book A", SoLuongDat: 6, DonGia: 100000 },
        ],
      },
    }),
    api("/ops/acquisitions/orders", {
      method: "POST",
      token: head.token,
      body: {
        MaKeHoach: maKH,
        MaNCC: "NCC01",
        ChiTiet: [
          { TenTaiLieuDat: "Race Book B", SoLuongDat: 6, DonGia: 100000 },
        ],
      },
    }),
  ]);
  assert.deepEqual([o1.status, o2.status].sort(), [201, 400]);

  // 3. Concurrent Online Fine Payment Race on DG002 (if TongNo > 0) or new reader
  const readers = await api<Array<{ MaDocGia: string; TongNo: number }>>(
    "/docgia",
    { token: lib.token },
  );
  const indebted = readers.data.find((r) => r.TongNo >= 1000);
  if (indebted) {
    const payAmt = indebted.TongNo;
    const [p1, p2] = await Promise.all([
      api("/phieuthu", {
        method: "POST",
        token: lib.token,
        body: { MaDocGia: indebted.MaDocGia, SoTienThu: payAmt },
      }),
      api("/phieuthu", {
        method: "POST",
        token: lib.token,
        body: { MaDocGia: indebted.MaDocGia, SoTienThu: payAmt },
      }),
    ]);
    assert.deepEqual([p1.status, p2.status].sort(), [201, 400]);
  }
});

test("Security & Logic Audit: IDOR Guards, Transfer State Machine, Duplicate Borrow & Double-Pay Guards", async () => {
  const head = await demoLogin("HEAD_LIBRARIAN");
  const lib = await demoLogin("LIBRARIAN");
  const reader = await demoLogin("READER");

  // 1. IDOR Guards: READER cannot inspect other reader cards or submit overrides for another reader
  assert.equal(
    (await api("/ops/cards/DG002", { token: reader.token })).status,
    403,
  );
  assert.equal(
    (
      await api("/ops/overrides", {
        method: "POST",
        token: reader.token,
        body: {
          MaDocGia: "DG002",
          SoLuongThem: 3,
          LyDo: "IDOR attempt",
          HanApDung: "2026-12-31",
        },
      })
    ).status,
    403,
  );

  // 2. Duplicate MaSach in single loan request must return clean 400 (not 500 SQLITE_CONSTRAINT)
  assert.equal(
    (
      await api("/phieumuon", {
        method: "POST",
        token: lib.token,
        body: { MaDocGia: "DG005", MaSachList: ["S002", "S002"] },
      })
    ).status,
    400,
  );

  // 3. Transfer State Machine Guard: cannot skip 'Đã duyệt' -> 'Đã nhập kho' directly
  const copiesRes = await api<any[]>("/ops/copies?maCN=CN01", {
    token: lib.token,
  });
  const readyCopy = copiesRes.data.find((c) => c.TinhTrang === "Sẵn sàng");
  assert.ok(readyCopy);
  const trf = await api<{ SoPhieuDC: string }>("/ops/transfers", {
    method: "POST",
    token: lib.token,
    body: { MaBanSao: readyCopy.MaBanSao, ChiNhanhNhan: "CN02" },
  });
  assert.equal(trf.status, 201);

  const skipAttempt = await api(
    `/ops/transfers/${trf.data.SoPhieuDC}/transition`,
    {
      method: "POST",
      token: head.token,
      body: { nextStatus: "Đã nhập kho" },
    },
  );
  assert.equal(skipAttempt.status, 400);

  // Reject cleanly to terminal state -> subsequent transition must fail (400)
  assert.equal(
    (
      await api(`/ops/transfers/${trf.data.SoPhieuDC}/transition`, {
        method: "POST",
        token: head.token,
        body: { nextStatus: "Từ chối" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api(`/ops/transfers/${trf.data.SoPhieuDC}/transition`, {
        method: "POST",
        token: head.token,
        body: { nextStatus: "Đã duyệt" },
      })
    ).status,
    400,
  );
});
