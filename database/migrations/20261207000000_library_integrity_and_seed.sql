-- Consistent portal workflow states, copy-level loans, and safe first-run defaults.

ALTER TABLE DATPHONG DROP CONSTRAINT IF EXISTS datphong_trangthai_check;
ALTER TABLE DATPHONG
  ADD CONSTRAINT datphong_trangthai_check
  CHECK (TrangThai IN ('Chờ duyệt', 'Đã xác nhận', 'Đã hủy'));

ALTER TABLE YEUCAUTAILIEU DROP CONSTRAINT IF EXISTS yeucautailieu_trangthai_check;
ALTER TABLE YEUCAUTAILIEU
  ADD CONSTRAINT yeucautailieu_trangthai_check
  CHECK (TrangThai IN ('Đang tiếp nhận', 'Đã duyệt mua', 'Đã bổ sung', 'Đã duyệt bổ sung', 'Đã có trong kho'));

ALTER TABLE CHITIETPHIEUMUON
  ADD COLUMN IF NOT EXISTS MaBanSao TEXT;
ALTER TABLE CHITIETPHIEUMUON
  DROP CONSTRAINT IF EXISTS chitietphieumuon_maphieumuon_masach_key;
ALTER TABLE CHITIETPHIEUMUON
  DROP CONSTRAINT IF EXISTS chitietphieumuon_maphieumuon_mabansao_key;
ALTER TABLE CHITIETPHIEUMUON
  ADD CONSTRAINT chitietphieumuon_maphieumuon_mabansao_key
  UNIQUE (MaPhieuMuon, MaBanSao);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chitietphieumuon_mabansao_fkey'
      AND conrelid = 'chitietphieumuon'::regclass
  ) THEN
    ALTER TABLE CHITIETPHIEUMUON
      ADD CONSTRAINT chitietphieumuon_mabansao_fkey
      FOREIGN KEY (MaBanSao) REFERENCES BANSAO(MaBanSao);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ctpm_bansao ON CHITIETPHIEUMUON(MaBanSao);

INSERT INTO THAMSO (
  MaThamSo,
  TuoiToiThieu,
  TuoiToiDa,
  ThoiHanThe,
  KhoangCachNamXuatBan,
  SoSachMuonToiDa,
  SoNgayMuonToiDa,
  TienPhatMoiNgay,
  SoLanGiaHanToiDa
)
VALUES (1, 18, 55, 6, 8, 5, 4, 1000, 2)
ON CONFLICT (MaThamSo) DO NOTHING;

INSERT INTO THELOAI (MaTheLoai, TenTheLoai)
VALUES
  ('A', 'Giáo trình CNTT (A)'),
  ('B', 'Tài liệu tham khảo (B)'),
  ('C', 'Luận văn & Nghiên cứu (C)')
ON CONFLICT (MaTheLoai) DO NOTHING;

INSERT INTO LOAIDOCGIA (
  MaLoaiDocGia,
  TenLoaiDocGia,
  TuoiToiThieu,
  TuoiToiDa,
  ThoiHanThe_Thang,
  SoTaiLieuToiDa,
  SoNgayMuonToiDa
)
VALUES
  ('X', 'Sinh viên / Học viên (X)', 18, 55, 6, 5, 4),
  ('Y', 'Giảng viên / Cán bộ (Y)', 18, 55, 6, 5, 4)
ON CONFLICT (MaLoaiDocGia) DO NOTHING;
