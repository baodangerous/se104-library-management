-- Section 2.2 compliance:
-- 1. BM6 fine receipt metadata (Bảng 2.2 #9 & Bảng 2.5 #7): related return receipt, fine reason, issuer
-- 2. Saved reports history (Bảng 2.2 #10): report type, period, aggregated data JSON, timestamp, issuer
-- 3. Fix sample book major code 'CNPM' -> 'KTPM' so all books belong to the 12 official UIT majors

BEGIN;

ALTER TABLE PHIEUTHUTIENPHAT
  ADD COLUMN IF NOT EXISTS MaPhieuTra TEXT REFERENCES PHIEUTRA(MaPhieuTra) ON DELETE SET NULL;

ALTER TABLE PHIEUTHUTIENPHAT
  ADD COLUMN IF NOT EXISTS LyDoPhat TEXT NOT NULL DEFAULT 'Chưa ghi nhận';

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

-- Reports are available through the authenticated server, not the public Data API.
ALTER TABLE BAOCAODALAP ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_baocaodalap_loai_thoigian
  ON BAOCAODALAP(LoaiBaoCao, ThoiDiemLap DESC);

UPDATE SACH SET MaNganh = 'KTPM' WHERE MaNganh = 'CNPM';

UPDATE TAIKHOAN a
SET Email = LOWER(a.TenDangNhap)
WHERE NULLIF(TRIM(a.Email), '') IS NULL
  AND a.TenDangNhap ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  AND NOT EXISTS (
    SELECT 1 FROM TAIKHOAN b WHERE b.MaTaiKhoan <> a.MaTaiKhoan
      AND LOWER(a.TenDangNhap) IN (LOWER(b.Email), LOWER(b.TenDangNhap))
  );

COMMIT;
