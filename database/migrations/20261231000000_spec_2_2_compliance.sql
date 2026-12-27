-- Section 2.2 compliance:
-- 1. BM6 fine receipt metadata (Bảng 2.2 #9 & Bảng 2.5 #7): related return receipt, fine reason, issuer
-- 2. Saved reports history (Bảng 2.2 #10): report type, period, aggregated data JSON, timestamp, issuer
-- 3. Fix sample book major code 'CNPM' -> 'KTPM' so all books belong to the 12 official UIT majors

BEGIN;

ALTER TABLE PHIEUTHUTIENPHAT
  ADD COLUMN IF NOT EXISTS MaPhieuTra TEXT REFERENCES PHIEUTRA(MaPhieuTra) ON DELETE SET NULL;

ALTER TABLE PHIEUTHUTIENPHAT
  ADD COLUMN IF NOT EXISTS LyDoPhat TEXT NOT NULL DEFAULT 'Trả sách quá hạn';

ALTER TABLE PHIEUTHUTIENPHAT
  ADD COLUMN IF NOT EXISTS NguoiLapPhieu TEXT;

CREATE TABLE IF NOT EXISTS BAOCAODALAP (
  MaBaoCao SERIAL PRIMARY KEY,
  LoaiBaoCao TEXT NOT NULL CHECK (LoaiBaoCao IN ('BM7.1', 'BM7.2')),
  KyBaoCao TEXT NOT NULL,
  DuLieuJson TEXT NOT NULL,
  ThoiDiemLap TEXT NOT NULL,
  NguoiLap TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_baocaodalap_loai_thoigian
  ON BAOCAODALAP(LoaiBaoCao, ThoiDiemLap DESC);

UPDATE SACH SET MaNganh = 'KTPM' WHERE MaNganh = 'CNPM';

UPDATE TAIKHOAN
SET Email = LOWER(TenDangNhap)
WHERE (Email IS NULL OR TRIM(Email) = '') AND TenDangNhap LIKE '%@%';

COMMIT;
