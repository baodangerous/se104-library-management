-- Danh sách gợi ý có thể quản lý cho nhà xuất bản, ngôn ngữ, nguồn và chủ đề.
CREATE TABLE IF NOT EXISTS book_entry_options (
  kind TEXT NOT NULL CHECK (kind IN ('publisher', 'language', 'source', 'subject')),
  value TEXT NOT NULL CHECK (length(trim(value)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (kind, value)
);

INSERT INTO book_entry_options (kind, value)
SELECT 'publisher', trim(nhaxuatban) FROM sach WHERE trim(coalesce(nhaxuatban, '')) <> ''
UNION SELECT 'language', trim(ngonngu) FROM sach WHERE trim(coalesce(ngonngu, '')) <> ''
UNION SELECT 'source', trim(nguontailieu) FROM sach WHERE trim(coalesce(nguontailieu, '')) <> ''
UNION SELECT 'subject', trim(chude) FROM sach WHERE trim(coalesce(chude, '')) <> ''
ON CONFLICT (kind, value) DO NOTHING;
