import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import { todayIsoDate, addDaysIso, addMonthsIso } from '../../shared/services/rules/dateUtils.ts';

test('Library services through the HTTP adapter with isolated PostgreSQL', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  for (const f of fs
    .readdirSync('database/migrations')
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    await db.exec(fs.readFileSync('database/migrations/' + f, 'utf8').replace(/^\uFEFF/, ''));
  }
  const day = todayIsoDate();
  await db.query(
    "insert into taikhoan(tendangnhap,matkhauhash,hoten,email,vaitro,trangthai,ngaytao) values ('qa',$1,'QA Admin','qa@example.test','ADMIN','ACTIVE','2026-01-01')",
    [await bcrypt.hash('local-only-qa', 4)],
  );

  Object.assign(process.env, {
    DATABASE_URL: 'postgres://localhost:1/test',
    JWT_SECRET: crypto.randomUUID(),
    ENV_FILE: 'nonexistent',
    CHATBOT_AI_ENABLED: 'false',
    AUTH_EMAIL_PROVIDER: 'gmail',
    GMAIL_APP_PASSWORD: '',
  });
  // One connection is sufficient here because the test performs requests serially.
  // Match pg's default conversion of PostgreSQL bigint (including COUNT) to string.
  const { pool } = await import('../../backend/src/database/postgres.ts');
  pool.query = async (sql, values) => {
    let r = await db.query(sql, values);
    for (let row of r.rows)
      for (let f of r.fields || [])
        if (f.dataTypeID === 20 && row[f.name] != null) row[f.name] = String(row[f.name]);
    return { ...r, rowCount: r.affectedRows };
  };
  pool.connect = async () => ({ query: pool.query, release() {} });
  const { apiV1Router } = await import('../../backend/src/api/v1/adapter.ts');
  const app = express();
  app.use(express.json());
  app.use('/api/v1', apiV1Router);
  app.use((err, req, res, next) => {
    console.log(err.message);
    res.sendStatus(500);
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await db.exec(
    `insert into docgia(madocgia,hoten,maloaidocgia,ngaysinh,diachi,email,ngaylapthe,ngayhethan,tongno) values('DG002','QA Reader','X','2000-01-01','Hanoi','test@example.test','2025-01-01','${addDaysIso(day, 365)}',0);insert into thethuvien(mathe,madocgia,ngaylap,ngayhethan,trangthai)values('TV-DG002','DG002','2025-01-01','${addDaysIso(day, 365)}','Đang dùng'); insert into taikhoan(tendangnhap,matkhauhash,hoten,email,vaitro,trangthai,ngaytao,madocgia) select 'test@example.test',matkhauhash,'QA Reader','test@example.test','READER','ACTIVE','2026-01-01','DG002' from taikhoan where tendangnhap='qa'`,
  );

  const rawFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = rawFetch;
    delete globalThis.window;
  });
  globalThis.fetch = (url, opt) => {
    assert.match(url, /^\/api\/v1\//);
    return rawFetch(base + url, opt);
  };
  const makeStore = () => {
    const m = new Map();
    return { setItem: (k, v) => m.set(k, v), getItem: (k) => m.get(k), removeItem: (k) => m.delete(k) };
  };
  globalThis.window = { localStorage: makeStore(), sessionStorage: makeStore() };
  const svc = async (name) =>
    (await import('../../frontend/src/services/' + name + 'Service.ts'))[name + 'Service'];
  const { apiRequest, setAuthToken } = await import('../../frontend/src/services/apiClient.ts');
  const [cir, room, op, resv, read, auth] = await Promise.all(
    ['circulation', 'serviceRequest', 'operational', 'reservation', 'reader', 'auth'].map(svc),
  );
  const login = async ([email, password]) => {
    setAuthToken(null);
    return (await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }))
      .token;
  };

  const admin = await login(['qa@example.test', 'local-only-qa']);
  const user = await login(['test@example.test', 'local-only-qa']);
  const id = 'DG002',
    book = 'S-DEMO-001';
  await t.test('permission defaults and toggling', async () => {
    setAuthToken(admin);
    const matrix = await op.getPermissionMatrix();
    for (const [role, n] of Object.entries({ ADMIN: 25, LIBRARIAN: 12, READER: 2 }))
      assert.equal(matrix.rolePermissions.filter((r) => r.MaVaiTro === role).length, n);
    const { hasPermission } = await import('../../backend/src/middleware/auth.ts');
    await db.exec("DELETE FROM vaitroquyen WHERE mavaitro = 'ADMIN' AND maquyen = 'COPY_MANAGE'");
    for (const enabled of [false, true]) {
      await assert.rejects(
        op.toggleRolePermission({ MaVaiTro: 'ADMIN', MaQuyen: 'COPY_MANAGE', enabled }),
        /luôn có toàn quyền/,
      );
      assert.equal(await hasPermission('ADMIN', 'COPY_MANAGE'), true);
      assert.equal(
        (await op.getPermissionMatrix()).rolePermissions.filter((r) => r.MaVaiTro === 'ADMIN').length,
        matrix.permissions.length,
      );
      for (const role of ['LIBRARIAN', 'READER']) {
        await op.toggleRolePermission({ MaVaiTro: role, MaQuyen: 'CATALOG_VIEW', enabled });
        assert.equal(await hasPermission(role, 'CATALOG_VIEW'), enabled);
        assert.equal(
          (await op.getPermissionMatrix()).rolePermissions.some(
            (r) => r.MaVaiTro === role && r.MaQuyen === 'CATALOG_VIEW',
          ),
          enabled,
        );
      }
    }
  });
  await t.test('category writes follow CATALOG_EDIT on the same session and protect occupied categories', async () => {
    await db.exec(`INSERT INTO taikhoan(tendangnhap,matkhauhash,hoten,email,vaitro,trangthai,ngaytao)
      SELECT 'qa-lib',matkhauhash,'QA Librarian','qa-lib@example.test','LIBRARIAN','ACTIVE',ngaytao
      FROM taikhoan WHERE tendangnhap='qa'`);
    const librarian = await login(['qa-lib@example.test', 'local-only-qa']);
    const catalog = await svc('admin');
    const category = { MaTheLoai: 'QATEST', TenTheLoai: 'QA category' };
    const toggle = async (enabled) => {
      setAuthToken(admin);
      await op.toggleRolePermission({ MaVaiTro: 'LIBRARIAN', MaQuyen: 'CATALOG_EDIT', enabled });
      setAuthToken(librarian);
      assert.equal(await catalog.canEditCategories(), enabled);
    };
    setAuthToken(librarian);
    assert.equal(await catalog.canEditCategories(), true);
    await catalog.createCategory(category);
    await toggle(false);
    for (const token of [librarian, user]) {
      setAuthToken(token);
      assert.equal(await catalog.canEditCategories(), false);
      assert.ok((await catalog.listCategories()).some(c => c.MaTheLoai === category.MaTheLoai));
      await assert.rejects(catalog.createCategory({ ...category, MaTheLoai: 'QANEW' }), /chưa được cấp quyền/);
      await assert.rejects(catalog.updateCategory('QATEST', 'Changed'), /chưa được cấp quyền/);
      await assert.rejects(catalog.deleteCategory('QATEST'), /chưa được cấp quyền/);
    }
    setAuthToken(admin);
    assert.equal(await catalog.canEditCategories(), true);
    await catalog.updateCategory('QATEST', 'Admin edit');
    await toggle(true);
    await catalog.updateCategory('QATEST', 'Librarian edit');
    await assert.rejects(catalog.deleteCategory('GT'), /đầu sách/);
    await catalog.deleteCategory('QATEST');
    assert.ok(!(await catalog.listCategories()).some(c => c.MaTheLoai === category.MaTheLoai));
  });
  await t.test('matrix governs 25 permissions, protects role boundaries and invalidates stale sessions', async () => {
    const librarian = await login(['qa-lib@example.test', 'local-only-qa']);
    const request = async (token, path, method = 'GET', payload = {}) =>
      rawFetch(base + '/api/v1/' + path, {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(payload),
      });
    const grants = async token => {
      setAuthToken(token);
      return (await apiRequest('/ops/permissions/me')).grants;
    };
    const original = await grants(librarian);
    assert.equal(original.length, 12);
    assert.deepEqual(await grants(user), ['ACQ_REQUEST', 'CATALOG_VIEW']);
    const all = await grants(admin);
    assert.equal(all.length, 25);
    const toggle = async (role, code, enabled) => {
      setAuthToken(admin);
      return op.toggleRolePermission({ MaVaiTro: role, MaQuyen: code, enabled });
    };
    for (const code of all) {
      if (!['ACQ_REQUEST', 'CATALOG_VIEW'].includes(code)) {
        await assert.rejects(toggle('READER', code, true), /không áp dụng/);
      }
      if (['ACCOUNT_MANAGE', 'BACKUP_MANAGE'].includes(code)) {
        await assert.rejects(toggle('LIBRARIAN', code, true), /không áp dụng/);
      } else {
        await toggle('LIBRARIAN', code, true);
        assert.ok((await grants(librarian)).includes(code), code);
        await toggle('LIBRARIAN', code, false);
        assert.ok(!(await grants(librarian)).includes(code), code);
      }
    }
    for (const [method, path, payload] of [
      ['POST','loans'], ['POST','returns'], ['POST','fine-payments'], ['POST','books'],
      ['POST','readers'], ['GET','auth/reader-registrations'], ['POST','ops/cards/DG002/lock'],
      ['POST','ops/copies'], ['GET','ops/transfers'], ['GET','ops/acquisitions'],
      ['POST','ops/acquisitions/receive'], ['GET','ops/inventory'], ['POST','ops/disposals'],
      ['POST','ops/transfers/test/transition',{ nextStatus: 'Đã duyệt' }],
      ['POST','ops/transfers/test/transition',{ nextStatus: 'Đã xuất kho' }],
      ['GET','ops/finance/reconcile'], ['POST','ops/finance/adjustments/test/decision'],
      ['POST','ops/overrides/test/decision'], ['PUT','regulations'], ['GET','audit-logs'],
      ['GET','accounts'], ['GET','system/backup'], ['POST','public/book-requests'],
    ]) {
      const response = await request(librarian, path, method, payload);
      assert.equal(response.status, 403, method + ' ' + path);
    }
    for (const code of original) await toggle('LIBRARIAN', code, true);
    assert.deepEqual(await grants(librarian), original);
    for (const path of ['loans','returns','fine-payments','readers','ops/inventory','ops/transfers']) {
      assert.equal((await request(librarian, path)).status, 200, path);
    }
    const self = (await db.query("SELECT mataikhoan FROM taikhoan WHERE tendangnhap='qa'")).rows[0].mataikhoan;
    assert.equal((await request(admin, 'accounts/'+self, 'PUT', { status: 'LOCKED' })).status, 400);
    assert.equal((await request(admin, 'accounts/'+self, 'DELETE')).status, 400);
    await db.exec("UPDATE taikhoan SET trangthai='LOCKED' WHERE tendangnhap='qa-lib'");
    assert.equal((await request(librarian, 'loans')).status, 401);
    await db.exec("UPDATE taikhoan SET trangthai='ACTIVE', vaitro='READER' WHERE tendangnhap='qa-lib'");
    assert.equal((await request(librarian, 'loans')).status, 401);
    await db.exec("UPDATE taikhoan SET vaitro='LIBRARIAN' WHERE tendangnhap='qa-lib'");
    setAuthToken(null);
    await apiRequest('/public/feedback', { method: 'POST', body: JSON.stringify({ topic: 'QA', NguoiGui: 'QA', LyDo: 'Test' }) });
    setAuthToken(admin);
    const reports = await svc('report');
    await reports.saveReport({ LoaiBaoCao: 'BM7.1', KyBaoCao: '12/2026', DuLieuJson: '{"total":1}' });
    const saved = (await reports.listSavedReports())[0];
    assert.equal(saved.KyBaoCao, '12/2026');
    assert.ok(Array.isArray(JSON.parse(saved.DuLieuJson).rows));
    await assert.rejects(reports.saveReport({ LoaiBaoCao: 'BM7.1', KyBaoCao: '13/2026' }));
    await reports.saveReport({ LoaiBaoCao: 'BM7.2', KyBaoCao: day });
    assert.equal(JSON.parse((await reports.listSavedReports())[0].DuLieuJson).ngay, day);
  });
  if (process.env.TEST_WORKSPACE_UI === '1') {
    await t.test('browser: admin changes grants while librarian and reader sessions remain open', async () => {
      const { chromium } = await import('@playwright/test');
      const browser = await chromium.launch();
      app.use(express.static('frontend/dist'));
      const failures = [];
      const open = async (token, route) => {
        setAuthToken(token);
        const session = await apiRequest('/auth/me');
        const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
        page.setDefaultTimeout(6000);
        page.on('pageerror', e => failures.push(e.message));
        page.on('response', r => { if (r.status() >= 400 && r.url().includes('/api/')) failures.push([r.status(), new URL(r.url()).pathname]); });
        await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
        await page.addInitScript(({ token, session }) => {
          sessionStorage.setItem('uit_library_jwt_v1', token);
          sessionStorage.setItem('uit_library_session_v2', JSON.stringify({ ...session, mode: 'workspace' }));
        }, { token, session });
        await page.goto(base + '/#/staff/' + route);
        await page.locator('nav[aria-label="Điều hướng chính"]').first().waitFor();
        return page;
      };
      try {
        const librarian = await login(['qa-lib@example.test', 'local-only-qa']);
        const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
        guest.setDefaultTimeout(6000);
        await guest.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
        await guest.goto(base + '/#/');
        const launcher = guest.getByRole('button', { name: 'Mở trợ lý AI UIT LibBot' });
        await launcher.waitFor();
        await guest.getByRole('button', { name: 'Mở menu điều hướng' }).click();
        await guest.getByRole('button', { name: 'Tin tức', exact: true }).click();
        await guest.getByRole('heading', { name: 'Tin tức & Sự kiện' }).waitFor();
        await guest.getByRole('button', { name: 'Mở menu điều hướng' }).click();
        await guest.getByRole('button', { name: 'Trang chủ', exact: true }).click();
        await guest.locator('input[placeholder*="Nhập tên sách"]').first().fill('Designing');
        await guest.locator('input[placeholder*="Nhập tên sách"]').first().press('Enter');
        await guest.waitForURL('**/#/catalog');
        const result = guest.getByRole('button', {name: /Designing Data/}).first();
        await result.click();
        await guest.waitForURL('**/#/book/S-DEMO-001');
        await guest.getByRole('dialog').waitFor();
        assert.equal(await launcher.isVisible(), false);
        await guest.goBack();
        await launcher.waitFor();
        await guest.setViewportSize({ width: 1440, height: 950 });
        await result.click();
        await guest.getByRole('dialog').getByRole('button', {name: 'Đóng', exact: true}).click();
        await launcher.click();
        await guest.getByRole('textbox', {name: 'Câu hỏi cho chatbot'}).fill('Tìm sách');
        await guest.keyboard.press('Control+k');
        await guest.locator('[role=dialog]:not([data-libbot-chat])').waitFor();
        assert.equal(await guest.locator('.libbot-launcher').isVisible(), false);
        await guest.keyboard.press('Escape');
        await guest.locator('[data-libbot-chat]').waitFor();
        assert.equal(await guest.getByRole('textbox', {name: 'Câu hỏi cho chatbot'}).inputValue(), 'Tìm sách');
        await guest.close();

        const staff = await open(librarian, 'loans');
        assert.equal(await staff.locator('.libbot-launcher').count(), 0);
        const menu = staff.locator('nav').getByText('Mượn / Trả sách', { exact: true }).first();
        await menu.waitFor();
        const collapse = staff.getByRole('button', { name: 'Thu gọn thanh điều hướng' });
        await collapse.click();
        await staff.getByRole('button', { name: 'Mở rộng thanh điều hướng' }).waitFor();
        await staff.getByRole('button', { name: 'Mở rộng thanh điều hướng' }).click();
        await staff.getByRole('button', { name: /Tài khoản: QA Librarian, Thủ thư/ }).click();
        await staff.getByRole('button', { name: 'Thông tin cá nhân' }).last().click();
        await staff.getByRole('heading', { name: 'Thông tin cá nhân' }).last().waitFor();
        await staff.goto(base + '/#/staff/circulation');
        await staff.getByRole('tab', { name: /Cho mượn sách/ }).waitFor();
        await staff.getByRole('tab', { name: /Nhận trả sách/ }).click();
        await staff.getByRole('tab', { name: /Cho mượn sách/ }).click();
        const manager = await open(admin, 'accounts');
        assert.equal(await manager.locator('.libbot-launcher').count(), 0);
        await manager.getByText('Ma trận phân quyền', { exact: true }).click();
        const checkbox = manager.locator('tr').filter({ hasText: 'LOAN_CREATE' }).getByRole('checkbox');
        await checkbox.waitFor();
        assert.equal(await checkbox.count(), 1);
        const set = async enabled => {
          const saved = manager.waitForResponse(r => r.url().endsWith('/ops/permissions/role') && r.request().method() === 'PUT');
          assert.notEqual(await checkbox.isChecked(), enabled);
          await checkbox.click();
          assert.equal((await saved).status(), 200);
          await manager.waitForFunction(expected =>
            document.querySelector('input[aria-label*="Cho mượn & gia hạn"]')?.checked === expected, enabled);
          await staff.evaluate(() => window.dispatchEvent(new Event('focus')));
        };
        await set(false);
        await staff.getByRole('tab', { name: /Nhận trả sách/ }).waitFor();
        assert.equal(await staff.getByRole('tab', { name: /Cho mượn sách/ }).count(), 0);
        await menu.waitFor();
        await staff.goto(base + '/#/staff/loans');
        await staff.getByRole('tab', { name: /Nhận trả sách/ }).waitFor();
        await set(true);
        await menu.waitFor();
        await menu.click();
        await staff.getByRole('tab', { name: /Cho mượn sách/ }).waitFor();
        const reader = await open(user, 'accounts');
        assert.equal(await reader.locator('nav').getByText('Cho mượn sách').count(), 0);
        assert.equal(await reader.getByText('Ma trận phân quyền', { exact: true }).count(), 0);
        assert.deepEqual(failures, []);
      } finally {
        await browser.close();
      }
    });
  }
  await t.test('reader renewal needs approval, lost card is blocked and replacement invalidates the old number', async () => {
    const librarian = await login(['qa-lib@example.test', 'local-only-qa']);
    const expiry = async () => (await db.query("SELECT ngayhethan FROM docgia WHERE madocgia=$1",[id])).rows[0].ngayhethan;
    for (const date of [addDaysIso(day,-2), addDaysIso(day,30)]) {
      await db.query('UPDATE docgia SET ngayhethan=$1 WHERE madocgia=$2', [date,id]);
      await db.query('UPDATE thethuvien SET ngayhethan=$1 WHERE madocgia=$2', [date,id]);
      setAuthToken(user);
      await op.renewCard(id);
      await assert.rejects(op.renewCard(id));
      assert.equal(await expiry(), date);
      setAuthToken(admin);
      const request = (await op.cardQueue()).find(r=>r.readerCode===id);
      setAuthToken(librarian);
      await assert.rejects(op.decideCard(request.queueId,true));
      setAuthToken(admin);
      await op.decideCard(request.queueId,true);
      assert.equal(await expiry(), addMonthsIso(date > day ? date : day,6));
      await assert.rejects(op.decideCard(request.queueId,true));
    }
    setAuthToken(user);
    const old = (await op.cardState()).currentCard;
    await op.reportLostCard(id, old);
    assert.ok(!(await op.cardState()).currentCard);
    await assert.rejects(resv.create(book,id));
    setAuthToken(librarian);
    await assert.rejects(cir.createLoan({ MaDocGia:id, NgayMuon:day, MaSachList:[book] }));
    const lost = (await op.cardQueue()).find(r=>r.readerCode===id);
    await op.decideCard(lost.queueId,true);
    setAuthToken(user);
    const replacement = (await op.cardState()).currentCard;
    assert.ok(replacement && replacement !== old);
    await assert.rejects(op.reportLostCard(id,old));
    assert.equal((await op.cardState()).currentCard,replacement);
  });
  await t.test('room purpose, book review and citation formats', async () => {
    setAuthToken(user);
    await op.submitBookReview(book, { SoSao: 4, NoiDung: 'QA review' });
    const nextMonday = addDaysIso(day, 8 - (new Date(day).getUTCDay() || 7));
    const booking = {
      MaPhong: 'P201',
      NguoiDat: 'QA Reader',
      MaSoSV: id,
      Email: 'test@example.test',
      NgayDat: nextMonday,
      KhungGio: '08:00 - 10:00',
      MucDich: 'QA group',
    };
    await assert.rejects(room.createRoomBooking({...booking, NgayDat: addDaysIso(nextMonday,-1)}), /Chủ nhật/);
    await assert.rejects(room.createRoomBooking({...booking, NgayDat: addDaysIso(day,-1)}));
    await room.createRoomBooking(booking);
    await assert.rejects(room.createRoomBooking({...booking, KhungGio:'08:00 – 10:00'}), /đã có nhóm/);
    assert.equal((await room.occupiedRooms(nextMonday)).length, 1);
    assert.equal((await room.listRoomBookings())[0].MucDich, 'QA group');
    for (const format of ['bibtex', 'ieee', 'apa', 'marc21', 'dublincore'])
      assert.ok((await op.exportCitation(book, format)).content);
  });
  async function newReaderAccount(email, status = 'ACTIVE') {
    const result = await db.query(
      `INSERT INTO taikhoan(tendangnhap,matkhauhash,hoten,email,vaitro,trangthai,ngaytao)
       SELECT $1,matkhauhash,'QA User 2',$1,'READER',$2,$3 FROM taikhoan WHERE tendangnhap='qa'
       RETURNING mataikhoan`, [email, status, day],
    );
    return result.rows[0].mataikhoan;
  }
  await t.test('direct issuance requires an active account without a pending application', async () => {
    setAuthToken(admin);
    const inactive = await newReaderAccount('inactive@example.test', 'PENDING');
    const applicant = await newReaderAccount('waiting@example.test');
    const active = await newReaderAccount('direct@example.test');
    await db.query("INSERT INTO reader_card_applications(account_id,birth_date,address) VALUES ($1,'2003-04-14','Hanoi')", [applicant]);
    const list = await auth.listUnlinkedReaderAccounts();
    assert.deepEqual(list.map(a => a.MaTaiKhoan), [active]);
    assert.equal(list[0].Email, 'direct@example.test');
    const issue = account => auth.approveUnlinkedReaderAccount(account, {
      readerTypeId: 'X', birthDate: '2003-04-14', address: 'Hanoi',
    });
    await assert.rejects(issue(inactive));
    await assert.rejects(issue(applicant));
    assert.ok((await issue(active)).MaDocGia);
    await assert.rejects(issue(active));
    assert.equal(await auth.pendingCardCount(), 1);
    assert.ok((await auth.approveReaderRegistration('waiting@example.test', 'X')).MaDocGia);
    assert.equal(await auth.pendingCardCount(), 0);
  });
  await t.test('reservation priority, cancellation, promotion on return and fulfillment', async () => {
    setAuthToken(admin);
    const other = (
      await read.create({
        MaTaiKhoan: await newReaderAccount('test2@example.test'),
        HoTen: 'QA User 2',
        MaLoaiDocGia: 'X',
        NgaySinh: '2003-04-14',
        DiaChi: 'Hanoi',
        Email: 'test2@example.test',
        NgayLapThe: day,
      })
    ).MaDocGia;
    const hold = await resv.create(book, id);
    assert.equal(hold.TrangThai, 'Đã giữ chỗ');
    await assert.rejects(resv.create(book, id), /đã đặt trước/);
    const queued = await resv.create(book, other);
    assert.equal(queued.TrangThai, 'Đang chờ');
    const librarian = await login(['qa-lib@example.test', 'local-only-qa']);
    setAuthToken(librarian);
    const borrow = (who) => cir.createLoan({ MaDocGia: who, NgayMuon: day, MaSachList: [book] });
    await assert.rejects(borrow(other), /Không đủ bản/);
    await resv.cancel(hold.MaDatTruoc);
    const state = async (r) => (await resv.list()).find((x) => x.MaDatTruoc === r.MaDatTruoc).TrangThai;
    assert.equal(await state(queued), 'Đã giữ chỗ');
    await borrow(other);
    assert.equal(await state(queued), 'Hoàn tất');
    const third = await resv.create(book, id);
    await assert.rejects(cir.renewLoanItem((await cir.listReaderActiveLoans(other))[0].MaChiTietMuon, day), /chờ mượn/);
    assert.equal(third.TrangThai, 'Đang chờ');
    await cir.createReturn({
      MaDocGia: other,
      NgayTra: day,
      MaChiTietMuonList: [(await cir.listReaderActiveLoans(other))[0].MaChiTietMuon],
    });
    assert.equal(await state(third), 'Đã giữ chỗ');
    await borrow(id);
    assert.equal(await state(third), 'Hoàn tất');
  });
  await t.test('renewal, circulation totals and duplicate demo payment', async () => {
    const ct = (await cir.listReaderActiveLoans(id))[0].MaChiTietMuon;
    setAuthToken(user);
    await cir.renewLoanItem(ct, day);
    setAuthToken(admin);
    const [year, month] = day.split('-');
    const report = await apiRequest('/reports/bm71?month=' + Number(month) + '&year=' + year);
    assert.equal(report.tongSoLuotMuon, 2);
    const late = addDaysIso(day, 12);
    await cir.createReturn({ MaDocGia: id, NgayTra: late, MaChiTietMuonList: [ct] });
    const fine = { MaDocGia: id, NgayThu: late, SoTienThu: 1000, LyDoPhat: "Trả trễ" };
    await assert.rejects(cir.createFineReceipt({ ...fine, LyDoPhat: ' ' }));
    await assert.rejects(cir.createFineReceipt({ ...fine, MaPhieuTra: 'invalid' }));
    const returnId = (await db.query('SELECT maphieutra FROM phieutra WHERE madocgia=$1 LIMIT 1', [id])).rows[0].maphieutra;
    const receipt = await cir.createFineReceipt({ ...fine, MaPhieuTra: returnId });
    assert.equal(receipt.MaPhieuTra, returnId);
    assert.equal(receipt.LyDoPhat, fine.LyDoPhat);
    setAuthToken(user);
    const pay = () =>
      op.payOnline({
        MaDocGia: id,
        KenhThanhToan: 'VNPay',
        SoTien: 1000,
        MaGD_CongThanhToan: 'QA-test-0001',
      });
    await pay();
    await assert.rejects(pay());
    assert.equal(
      Number((await db.query('select tongno from docgia where madocgia=$1', [id])).rows[0].tongno),
      2000,
    );
  });
  await t.test('dashboard distinguishes loans, returns and fine receipts', async () => {
    setAuthToken(admin);
    const { giaoDichGanDay } = await cir.getDashboardSummary();
    assert.deepEqual(new Set(giaoDichGanDay.map(tx => tx.loai)), new Set(['MUON', 'TRA', 'THU_PHAT']));
    for (const tx of giaoDichGanDay) {
      assert.match(tx.moTa, { MUON: /^Mượn /, TRA: /^Trả /, THU_PHAT: /^Thu / }[tx.loai]);
    }
  });
  await t.test('copy quantity and status', async () => {
    setAuthToken(admin);
    const before = await op.listCopies();
    const sample = before[0];
    await op.createCopies({ MaSach: sample.MaSach, MaCN: sample.MaCN, SoLuong: 2 });
    assert.equal((await op.listCopies()).length, before.length + 2);
    await op.updateCopyStatus(sample.MaBanSao, { TinhTrang: 'Đang sửa', LyDo: 'QA' });
  });
  await t.test('all password entry points enforce the same policy without changing old logins', async () => {
    const email = 'test@example.test';
    const weak = '12345678';
    const changed = 'Change-123';
    const reset = 'Reset-123';
    const adminService = await svc('admin');
    const token = crypto.randomUUID();
    const { rows: [account] } = await db.query('SELECT mataikhoan FROM taikhoan WHERE email=$1', [email]);
    const accountId = account.mataikhoan;
    setAuthToken(null);
    await assert.rejects(auth.register({ fullName: 'New Reader', email: 'new@example.test', password: weak }), /chữ hoa/);
    setAuthToken(admin);
    await assert.rejects(adminService.updateAccount(accountId, { MatKhauMoi: weak }), /chữ hoa/);
    setAuthToken(user);
    await assert.rejects(auth.changePassword('local-only-qa', weak, weak), /chữ hoa/);
    await auth.changePassword('local-only-qa', changed, changed);
    assert.ok(await login([email, changed]));
    await db.query(
      "INSERT INTO password_reset_tokens(account_id,token_hash,expires_at) VALUES ($1,$2,NOW()+INTERVAL '30 minutes')",
      [accountId, createHash('sha256').update(token).digest('hex')],
    );
    await assert.rejects(auth.resetPassword(token, weak, weak), /chữ hoa/);
    assert.ok(await login([email, changed]));
    await auth.resetPassword(token, reset, reset);
    assert.ok(await login([email, reset]));
    await assert.rejects(auth.resetPassword(token, changed, changed));
  });
});
