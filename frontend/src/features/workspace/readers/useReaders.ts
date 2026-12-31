import * as React from 'react';
import { toast } from 'sonner';
import { readerService, type ReaderInput } from '../../../services/readerService';
import { formatDateVn } from '../../../services/rules/dateUtils';
import type { DocGia, LoaiDocGia, ThamSo } from '../../../types/library';

export function useReaders() {
  const [readers, setReaders] = React.useState<DocGia[]>([]);
  const [loaiList, setLoaiList] = React.useState<LoaiDocGia[]>([]);
  const [thamSo, setThamSo] = React.useState<ThamSo | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState('');
  const [loaiFilter, setLoaiFilter] = React.useState('ALL');

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [rData, lData, tsData] = await Promise.all([
        readerService.list(search, loaiFilter),
        readerService.listTypes(),
        readerService.getParams(),
      ]);
      setReaders(rData);
      setLoaiList(lData);
      setThamSo(tsData);
    } catch (err: any) {
      toast.error(err?.message || 'Không thể tải danh sách độc giả.');
    } finally {
      setLoading(false);
    }
  }, [search, loaiFilter]);

  React.useEffect(() => {
    const timer = setTimeout(loadData, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  async function saveReader(editing: DocGia | null, payload: ReaderInput) {
    if (editing) {
      await readerService.update(editing.MaDocGia, payload);
      toast.success(`Đã cập nhật thông tin độc giả ${editing.MaDocGia}`);
    } else {
      const created = await readerService.create(payload);
      toast.success(created.emailSent === undefined
        ? `Đã lập thẻ độc giả ${created.MaDocGia} (Hết hạn ${formatDateVn(created.NgayHetHan)})`
        : created.emailSent
          ? `Đã tạo hồ sơ ${created.MaDocGia} chờ xác nhận email. Thẻ sẽ có hiệu lực sau khi xác nhận. Mật khẩu ban đầu: 123456789.`
          : `Đã tạo hồ sơ ${created.MaDocGia} ở trạng thái chờ xác nhận, nhưng email chưa gửi được.`);
    }
    await loadData();
  }

  async function deleteReader(reader: DocGia) {
    await readerService.remove(reader.MaDocGia);
    toast.success(`Đã xóa thẻ độc giả ${reader.MaDocGia}`);
    await loadData();
  }

  async function renewReaderCard(reader: DocGia) {
    const result = await readerService.renewCard(reader.MaDocGia);
    toast.success(result.expiresAt
      ? `Đã gia hạn thẻ ${reader.MaDocGia} đến ${formatDateVn(result.expiresAt)} theo quy định.`
      : 'Đã gửi yêu cầu gia hạn đến nhân viên thư viện.');
    await loadData();
  }

  return {
    readers,
    loaiList,
    thamSo,
    loading,
    search,
    setSearch,
    loaiFilter,
    setLoaiFilter,
    saveReader,
    deleteReader,
    renewReaderCard,
  };
}

