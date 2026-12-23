-- Khôi phục bộ quy định mặc định nếu bảng THAMSO bị để trống.
INSERT INTO thamso (
  mathamso,
  tuoitoithieu,
  tuoitoida,
  thoihanthe,
  khoangcachnamxuatban,
  sosachmuontoida,
  songaymuontoida,
  tienphatmoingay,
  solangiahantoida
)
VALUES (1, 18, 55, 6, 8, 5, 4, 1000, 2)
ON CONFLICT (mathamso) DO NOTHING;
