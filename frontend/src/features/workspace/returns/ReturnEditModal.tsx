import * as React from 'react';
import { Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { ConfirmDialog, ModalDialog } from '../../../components/ui/dialog';
import { FieldLabel, SelectInput, TextInput } from '../../../components/ui/input';
import { circulationService } from '../../../services/circulationService';
import { formatDateVn, formatVnd } from '../../../services/rules/dateUtils';
import { calculateReturnFine } from '../../../services/rules/circulationRules';
import type { DocGia, PhieuMuon, PhieuTra } from '../../../types/library';

export function ReturnEditModal({
  value,
  readers,
  onClose,
  onSave,
}: {
  value: PhieuTra | null;
  readers: DocGia[];
  onClose: () => void;
  onSave: (slip: PhieuTra, readerId: string, returnDate: string, detailIds: number[]) => Promise<void>;
}) {
  const [readerId, setReaderId] = React.useState('');
  const [returnDate, setReturnDate] = React.useState('');
  const [selectedIds, setSelectedIds] = React.useState<number[]>([]);
  const [loans, setLoans] = React.useState<PhieuMuon[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!value) return;
    setReaderId(value.MaDocGia);
    setReturnDate(value.NgayTra);
    setSelectedIds(value.ChiTiet.map((item) => item.MaChiTietMuon));
    setLoading(true);
    circulationService.listLoans().then(setLoans).catch((error) => toast.error(error instanceof Error ? error.message : 'Không tải được danh sách sách đã mượn.')).finally(() => setLoading(false));
  }, [value]);

  const availableItems = React.useMemo(() => {
    if (!value) return [];
    const items = loans.filter((loan) => loan.MaDocGia === readerId).flatMap((loan) => loan.ChiTiet)
      .filter((item) => !item.DaTra || value.ChiTiet.some((current) => current.MaChiTietMuon === item.MaChiTietMuon));
    return items;
  }, [loans, readerId, value]);

  const estimatedFine = availableItems.filter((item) => selectedIds.includes(item.MaChiTietMuon))
    .reduce((sum, item) => sum + calculateReturnFine(item.HanTra, returnDate).tienPhat, 0);

  async function submit() {
    if (!value) return;
    setSaving(true);
    try {
      await onSave(value, readerId, returnDate, selectedIds);
      setConfirm(false);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật phiếu trả.');
    } finally {
      setSaving(false);
    }
  }

  return <>
    <ModalDialog open={Boolean(value)} onOpenChange={(open) => !open && onClose()} title={`Chỉnh sửa phiếu trả${value ? ` · ${value.MaPhieuTra}` : ''}`} description="Chọn lại độc giả, ngày trả và các sách đã nhận trả.">
      {value && <form onSubmit={(event) => { event.preventDefault(); setConfirm(true); }} className="space-y-4">
        <div>
          <FieldLabel htmlFor="edit-return-reader" required>Độc giả</FieldLabel>
          <SelectInput id="edit-return-reader" required value={readerId} onChange={(event) => { setReaderId(event.target.value); setSelectedIds([]); }}>
            {readers.map((reader) => <option key={reader.MaDocGia} value={reader.MaDocGia}>{reader.MaDocGia} · {reader.HoTen}</option>)}
          </SelectInput>
        </div>
        <div>
          <FieldLabel htmlFor="edit-return-date" required>Ngày trả</FieldLabel>
          <TextInput id="edit-return-date" type="date" required value={returnDate} onChange={(event) => setReturnDate(event.target.value)} />
        </div>
        <div>
          <FieldLabel required>Sách nhận trả</FieldLabel>
          <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {loading ? <p className="p-4 text-xs text-slate-500">Đang tải sách...</p> : availableItems.length === 0 ? <p className="p-4 text-xs text-slate-500">Độc giả không có sách phù hợp để đưa vào phiếu.</p> : availableItems.map((item) => {
              const checked = selectedIds.includes(item.MaChiTietMuon);
              const fine = calculateReturnFine(item.HanTra, returnDate).tienPhat;
              return <label key={item.MaChiTietMuon} className="flex cursor-pointer items-center gap-2.5 px-3 py-2.5 hover:bg-slate-50">
                <input type="checkbox" checked={checked} onChange={() => setSelectedIds((current) => checked ? current.filter((id) => id !== item.MaChiTietMuon) : [...current, item.MaChiTietMuon])} />
                <span className="min-w-0 flex-1 text-xs"><span className="mr-2 font-mono text-slate-500">{item.MaSach}</span>{item.TenSach}<span className="ml-2 text-slate-400">Hạn {formatDateVn(item.HanTra)}</span></span>
                <span className="text-xs font-medium text-rose-700">{formatVnd(fine)}</span>
              </label>;
            })}
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">Tổng phạt dự kiến: <strong>{formatVnd(estimatedFine)}</strong></div>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={loading || !readerId || !returnDate || selectedIds.length === 0}><Pencil className="h-4 w-4" />Lưu thay đổi</Button></div>
      </form>}
    </ModalDialog>
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Xác nhận chỉnh sửa phiếu trả" description="Thay đổi sẽ cập nhật sách đã nhận, tồn sách và tiền phạt của độc giả. Bạn xác nhận lưu?" confirmLabel="Xác nhận lưu" onConfirm={submit} loading={saving} />
  </>;
}
