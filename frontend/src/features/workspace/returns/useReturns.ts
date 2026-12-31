import * as React from 'react';
import { toast } from 'sonner';
import {
  circulationService,
  type ActiveBorrowedItem,
} from '../../../services/circulationService';
import { readerService } from '../../../services/readerService';
import { calculateReturnFine } from '../../../services/rules/circulationRules';
import { formatVnd, todayIsoDate } from '../../../services/rules/dateUtils';
import type { DocGia, PhieuTra } from '../../../types/library';

export function useReturns() {
  const [readers, setReaders] = React.useState<DocGia[]>([]);
  const [returnsList, setReturnsList] = React.useState<PhieuTra[]>([]);
  const [selectedReaderId, setSelectedReaderId] = React.useState('');
  const [activeItems, setActiveItems] = React.useState<ActiveBorrowedItem[]>([]);
  const [selectedItemIds, setSelectedItemIds] = React.useState<number[]>([]);
  const [ngayTra, setNgayTra] = React.useState(todayIsoDate());
  const [loading, setLoading] = React.useState(true);
  const [loadingActive, setLoadingActive] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const loadBase = React.useCallback(async () => {
    try {
      setLoading(true);
      const [r, rt] = await Promise.all([
        readerService.list(),
        circulationService.listReturns(),
      ]);
      setReaders(r);
      setReturnsList(rt);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tải dữ liệu nhận trả');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadBase();
  }, [loadBase]);

  const activeRequest = React.useRef(0);
  const loadActiveForReader = React.useCallback(async (maDocGia: string) => {
    const request = ++activeRequest.current;
    setActiveItems([]);
    setSelectedItemIds([]);
    setLoadingActive(Boolean(maDocGia));
    if (!maDocGia) return;
    try {
      const items = await circulationService.listReaderActiveLoans(maDocGia);
      if (request !== activeRequest.current) return;
      setActiveItems(items);
      setSelectedItemIds(items.map((i) => i.MaChiTietMuon));
    } catch (err) {
      if (request === activeRequest.current) {
        toast.error(err instanceof Error ? err.message : 'Không thể tải sách đang mượn');
      }
    } finally {
      if (request === activeRequest.current) setLoadingActive(false);
    }
  }, []);

  function selectReader(maDocGia: string) {
    setSelectedReaderId(maDocGia);
    loadActiveForReader(maDocGia);
  }

  function toggleItem(id: number) {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  const selectedReader = readers.find((r) => r.MaDocGia === selectedReaderId) || null;

  const estimatedTotalFine = React.useMemo(
    () =>
      activeItems
        .filter((item) => selectedItemIds.includes(item.MaChiTietMuon))
        .reduce((sum, item) => sum + calculateReturnFine(item.HanTra, ngayTra).tienPhat, 0),
    [activeItems, selectedItemIds, ngayTra]
  );

  async function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReaderId || selectedItemIds.length === 0) {
      toast.error('Vui lòng chọn độc giả và ít nhất 1 quyển sách cần trả.');
      return;
    }
    try {
      setSubmitting(true);
      const res = await circulationService.createReturn({
        MaDocGia: selectedReaderId,
        NgayTra: ngayTra,
        MaChiTietMuonList: selectedItemIds,
      });
      toast.success(
        `Đã lập phiếu trả ${res.MaPhieuTra}. Tiền phạt kỳ này: ${formatVnd(res.TongTienPhat)}.`
      );
      if (res.HeldReservations?.length > 0) {
        for (const held of res.HeldReservations) {
          toast.info(`Đã tự giữ sách ${held.MaSach} cho độc giả đặt trước ${held.HoTenDocGia}.`);
        }
      }
      await loadBase();
      await loadActiveForReader(selectedReaderId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lập phiếu trả sách');
    } finally {
      setSubmitting(false);
    }
  }

  async function updateReturn(slip: PhieuTra, readerId: string, returnDate: string, detailIds: number[]) {
    const result = await circulationService.updateReturn(slip.MaPhieuTra, {
      MaDocGia: readerId,
      NgayTra: returnDate,
      MaChiTietMuonList: detailIds,
    });
    toast.success(`Đã cập nhật phiếu trả ${slip.MaPhieuTra}. Tiền phạt mới: ${formatVnd(result.TongTienPhat)}.`);
    await loadBase();
  }

  return {
    readers,
    returnsList,
    selectedReaderId,
    selectedReader,
    activeItems,
    selectedItemIds,
    ngayTra,
    setNgayTra,
    loading,
    loadingActive,
    submitting,
    estimatedTotalFine,
    selectReader,
    toggleItem,
    submitReturn,
    updateReturn,
  };
}

