-- Restore the default reader types required by the reader-card form.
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
