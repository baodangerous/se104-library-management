import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import { todayIsoDate, addDaysIso } from '../../shared/services/rules/dateUtils.ts';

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
  await t.test('room purpose, book review and citation formats', async () => {
    setAuthToken(user);
    await op.submitBookReview(book, { SoSao: 4, NoiDung: 'QA review' });
    await room.createRoomBooking({
      MaPhong: 'P201',
      NguoiDat: 'QA Reader',
      MaSoSV: id,
      Email: 'test@example.test',
      NgayDat: addDaysIso(day, 1),
      KhungGio: '07:30 - 09:30',
      MucDich: 'QA group',
    });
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
    const borrow = (who) => cir.createLoan({ MaDocGia: who, NgayMuon: day, MaSachList: [book] });
    await assert.rejects(borrow(other), /Không đủ bản/);
    await resv.cancel(hold.MaDatTruoc);
    const state = async (r) => (await resv.list()).find((x) => x.MaDatTruoc === r.MaDatTruoc).TrangThai;
    assert.equal(await state(queued), 'Đã giữ chỗ');
    await borrow(other);
    assert.equal(await state(queued), 'Hoàn tất');
    const third = await resv.create(book, id);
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
    await cir.createFineReceipt({ MaDocGia: id, NgayThu: late, SoTienThu: 1000 });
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
  await t.test('copy quantity and status', async () => {
    setAuthToken(admin);
    const before = await op.listCopies();
    const sample = before[0];
    await op.createCopies({ MaSach: sample.MaSach, MaCN: sample.MaCN, SoLuong: 2 });
    assert.equal((await op.listCopies()).length, before.length + 2);
    await op.updateCopyStatus(sample.MaBanSao, { TinhTrang: 'Đang sửa', LyDo: 'QA' });
  });
});
