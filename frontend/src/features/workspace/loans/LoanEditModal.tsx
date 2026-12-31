import * as React from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { ConfirmDialog, ModalDialog } from '../../../components/ui/dialog';
import { FieldLabel, SelectInput, TextInput } from '../../../components/ui/input';
import { toast } from 'sonner';
import type { DocGia, PhieuMuon, Sach } from '../../../types/library';

export function LoanEditModal({
  loan,
  readers,
  books,
  onClose,
  onSave,
}: {
  loan: PhieuMuon | null;
  readers: DocGia[];
  books: Sach[];
  onClose: () => void;
  onSave: (loan: PhieuMuon, readerId: string, loanDate: string, bookIds: string[]) => Promise<void>;
}) {
  const [readerId, setReaderId] = React.useState('');
  const [loanDate, setLoanDate] = React.useState('');
  const [bookIds, setBookIds] = React.useState<string[]>([]);
  const [bookToAdd, setBookToAdd] = React.useState('');
  const [confirm, setConfirm] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!loan) return;
    setReaderId(loan.MaDocGia);
    setLoanDate(loan.NgayMuon);
    setBookIds(loan.ChiTiet.map((item) => item.MaSach));
    setBookToAdd('');
    setConfirm(false);
  }, [loan]);

  const counts = React.useMemo(() => {
    const result = new Map<string, number>();
    for (const id of bookIds) result.set(id, (result.get(id) ?? 0) + 1);
    return result;
  }, [bookIds]);

  async function submit() {
    if (!loan) return;
    setSaving(true);
    try {
      await onSave(loan, readerId, loanDate, bookIds);
      setConfirm(false);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật phiếu mượn.');
    } finally {
      setSaving(false);
    }
  }

  const titleFor = (id: string) => books.find((book) => book.MaSach === id)?.TenSach || id;
  const open = Boolean(loan);

  return (
    <>
      <ModalDialog open={open} onOpenChange={(next) => !next && onClose()} title={`Chỉnh sửa phiếu mượn${loan ? ` · ${loan.MaPhieuMuon}` : ''}`} description="Chọn lại độc giả, ngày mượn và sách trong danh mục.">
        {loan && <form onSubmit={(event) => { event.preventDefault(); setConfirm(true); }} className="space-y-4">
          <div>
            <FieldLabel htmlFor="edit-loan-reader" required>Độc giả</FieldLabel>
            <SelectInput id="edit-loan-reader" required value={readerId} onChange={(event) => setReaderId(event.target.value)}>
              {readers.map((reader) => <option key={reader.MaDocGia} value={reader.MaDocGia}>{reader.MaDocGia} · {reader.HoTen}</option>)}
            </SelectInput>
          </div>
          <div>
            <FieldLabel htmlFor="edit-loan-date" required>Ngày mượn</FieldLabel>
            <TextInput id="edit-loan-date" type="date" required value={loanDate} onChange={(event) => setLoanDate(event.target.value)} />
          </div>
          <div>
            <FieldLabel htmlFor="edit-loan-book">Thêm sách từ danh mục</FieldLabel>
            <div className="flex gap-2">
              <SelectInput id="edit-loan-book" value={bookToAdd} onChange={(event) => setBookToAdd(event.target.value)}>
                <option value="">Chọn sách</option>
                {books.filter((book) => (book.SoLuong ?? 0) > 0 || counts.has(book.MaSach)).map((book) => (
                  <option key={book.MaSach} value={book.MaSach}>{book.MaSach} · {book.TenSach} · Còn {book.SoLuong ?? 0}</option>
                ))}
              </SelectInput>
              <Button type="button" variant="outline" disabled={!bookToAdd} onClick={() => { if (bookToAdd) setBookIds((current) => [...current, bookToAdd]); setBookToAdd(''); }} aria-label="Thêm sách">
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">Sách trong phiếu ({bookIds.length})</p>
            {bookIds.length === 0 ? <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Phiếu phải có ít nhất một quyển sách.</p> : (
              <ul className="max-h-44 space-y-1 overflow-y-auto">
                {bookIds.map((id, index) => <li key={`${id}-${index}`} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <span className="min-w-0 truncate"><span className="mr-2 font-mono text-slate-500">{id}</span>{titleFor(id)}</span>
                  <button type="button" onClick={() => setBookIds((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label={`Bỏ ${titleFor(id)}`}><X className="h-3.5 w-3.5" /></button>
                </li>)}
              </ul>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
            <Button type="submit" disabled={!readerId || !loanDate || bookIds.length === 0}>Lưu thay đổi</Button>
          </div>
        </form>}
      </ModalDialog>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Xác nhận chỉnh sửa phiếu mượn" description="Thay đổi sẽ cập nhật độc giả, hạn trả và số lượng sách; các phiếu trả liên quan sẽ được tính lại. Bạn xác nhận lưu thay đổi?" confirmLabel="Xác nhận lưu" onConfirm={submit} loading={saving} />
    </>
  );
}
