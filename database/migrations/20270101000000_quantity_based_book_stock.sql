-- Convert active inventory from per-copy rows to available quantity per title.
-- The old copy records are retained as legacy references so existing loan history
-- and finance records remain intact; new operations use SOLUONGSACH only.
CREATE TABLE IF NOT EXISTS SOLUONGSACH (
  MaSach TEXT PRIMARY KEY REFERENCES SACH(MaSach) ON DELETE CASCADE,
  SoLuong INTEGER NOT NULL DEFAULT 0 CHECK (SoLuong >= 0)
);

INSERT INTO SOLUONGSACH (MaSach, SoLuong)
SELECT s.MaSach, COUNT(b.MaBanSao) FILTER (WHERE b.TinhTrang = 'Sẵn sàng')::integer
FROM SACH s
LEFT JOIN BANSAO b ON b.MaSach = s.MaSach
GROUP BY s.MaSach
ON CONFLICT (MaSach) DO NOTHING;

ALTER TABLE BANSAO RENAME TO BANSAO_LEGACY;
