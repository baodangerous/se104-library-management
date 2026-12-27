import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('BM6 migration rolls back on failure, preserves historical receipts and is repeatable', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const dir = 'database/migrations/';
  const target = '20261231000000_spec_2_2_compliance.sql';
  const read = file => fs.readFileSync(dir + file, 'utf8').replace(/^\uFEFF/, '');
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.sql') && f < target).sort()) {
    await db.exec(read(file));
  }
  const one = async sql => (await db.query(sql)).rows[0];
  await db.exec(`
    INSERT INTO docgia(madocgia,hoten,maloaidocgia,ngaysinh,diachi,email,ngaylapthe,ngayhethan,tongno)
    VALUES('DGQA','QA','X','2000-01-01','UIT','qa@test.example','2025-01-01','2026-01-01',0);
    INSERT INTO phieuthutienphat(maphieuthu,madocgia,ngaythu,tongnotruocthu,sotienthu,conlai)
    VALUES('QA','DGQA','2025-01-02',500,500,0);
    INSERT INTO taikhoan(tendangnhap,matkhauhash,hoten,email,vaitro,trangthai,ngaytao)
    VALUES ('Test@example.test','unused','test',NULL,'READER','ACTIVE','2026-01-01'),
           ('foo@','unused','test',NULL,'READER','ACTIVE','2026-01-01'),
           ('other@example.test','unused','test',NULL,'READER','ACTIVE','2026-01-01'),
           ('abc','unused','test','other@example.test','READER','ACTIVE','2026-01-01');
    UPDATE sach SET manganh='CNPM' WHERE masach='S-DEMO-005';
  `);
  const receipt = await one('SELECT * FROM phieuthutienphat');
  const sql = read(target);
  await assert.rejects(db.exec(sql.replace('COMMIT;', 'SELECT 1/0; COMMIT;')), /division by zero/);
  await db.exec('ROLLBACK');
  assert.deepEqual(await one('SELECT * FROM phieuthutienphat'), receipt);
  assert.equal((await one("SELECT to_regclass('baocaodalap') AS reports")).reports, null);
  assert.equal((await one("SELECT manganh FROM sach WHERE masach='S-DEMO-005'")).manganh, 'CNPM');
  await db.exec(sql);
  await db.exec(sql);
  assert.deepEqual(await one('SELECT * FROM phieuthutienphat'), {
    ...receipt, maphieutra: null, lydophat: 'Chưa ghi nhận', nguoilapphieu: null,
  });
  assert.equal((await one("SELECT manganh FROM sach WHERE masach='S-DEMO-005'")).manganh, 'KTPM');
  assert.equal((await one("SELECT email FROM taikhoan WHERE tendangnhap='Test@example.test'")).email, 'test@example.test');
  assert.equal((await one("SELECT count(*)::int AS n FROM taikhoan WHERE email IS NULL")).n, 2);
  await assert.rejects(db.exec("UPDATE phieuthutienphat SET maphieutra='invalid'"), /foreign key/);
});
