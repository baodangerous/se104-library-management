import * as React from 'react';
import { BookUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { SurfaceCard, SurfaceCardHeader } from '../../../components/ui/card';
import { FieldLabel, SelectInput, TextInput } from '../../../components/ui/input';
import { addDaysIso, isValidIsoDate, todayIsoDate } from '../../../services/rules/dateUtils';
import type { DocGia, PhieuMuon, Sach, ThamSo } from '../../../types/library';
import { LoanBookSelector } from './LoanBookSelector';
import { LoanEligibilityBox, type LoanRuleStatus } from './LoanEligibilityBox';

interface LoanFormCardProps {
  readers: DocGia[];
  loans: PhieuMuon[];
  books: Sach[];
  thamSo: ThamSo | null;
  onCreateLoan: (maDocGia: string, ngayMuon: string, maSachList: string[]) => Promise<void>;
}

export function LoanFormCard({ readers, loans, books, thamSo, onCreateLoan }: LoanFormCardProps) {
  const [selectedReaderId, setSelectedReaderId] = React.useState('');
  const [ngayMuon, setNgayMuon] = React.useState(todayIsoDate());
  const [selectedBookIds, setSelectedBookIds] = React.useState<string[]>([]);
  const [bookSearch, setBookSearch] = React.useState('');
  const [scanCode, setScanCode] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const scanInputRef = React.useRef<HTMLInputElement>(null);

  const selectedReader = readers.find((r) => r.MaDocGia === selectedReaderId) || null;
  const availableBooks = React.useMemo(() => {
    const kw = bookSearch.trim().toLowerCase();
    return books.filter((b) => {
      if (b.TinhTrang !== 'Có sẵn') return false;
      if (!kw) return true;
      return (
        b.MaSach.toLowerCase().includes(kw) ||
        b.TenSach.toLowerCase().includes(kw) ||
        b.TacGiaList.some((a) => a.toLowerCase().includes(kw))
      );
    });
  }, [books, bookSearch]);

  const ruleStatus = React.useMemo<LoanRuleStatus | null>(() => {
    if (!selectedReader || !thamSo || !isValidIsoDate(ngayMuon)) return null;
    const cardValid = selectedReader.NgayLapThe <= ngayMuon && ngayMuon <= selectedReader.NgayHetHan &&
      selectedReader.usableCardUntil !== null && (!selectedReader.usableCardUntil || ngayMuon <= selectedReader.usableCardUntil);
    const overdueCount = ngayMuon === todayIsoDate()
      ? Number(selectedReader.SoSachQuaHan ?? 0)
      : loans.filter(loan => loan.MaDocGia === selectedReaderId)
          .flatMap(loan => loan.ChiTiet)
          .filter(detail => !detail.DaTra && detail.HanTra < ngayMuon).length;
    const currentHeld = Number(selectedReader.SoSachDangMuon ?? 0);
    const extra = (selectedReader.loanAllowances ?? []).reduce((sum, item) =>
      item.untilDate >= ngayMuon ? sum + item.extraBooks : sum, 0);
    const maxAllowed = thamSo.SoSachMuonToiDa + extra;
    return {
      cardValid,
      overdueCount,
      noOverdue: overdueCount === 0,
      withinLimit: currentHeld + selectedBookIds.length <= maxAllowed,
      currentHeld,
      maxAllowed,
      hanTra: addDaysIso(ngayMuon, thamSo.SoNgayMuonToiDa),
    };
  }, [selectedReader, selectedReaderId, loans, thamSo, ngayMuon, selectedBookIds.length]);

  const blockedReason = !selectedReader ? 'Vui lòng chọn độc giả mượn sách.'
    : !isValidIsoDate(ngayMuon) ? 'Vui lòng nhập ngày mượn hợp lệ.'
    : !ruleStatus ? 'Chưa tải được quy định mượn sách.'
    : selectedReader.usableCardUntil === null ? 'Độc giả chưa có thẻ đang dùng. Hãy kiểm tra thẻ bị khóa hoặc báo mất.'
    : ngayMuon < selectedReader.NgayLapThe ? 'Ngày mượn phải từ ngày lập thẻ trở đi.'
    : !ruleStatus.cardValid ? 'Thẻ đã hết hạn vào ngày mượn.'
    : !ruleStatus.noOverdue ? 'Độc giả cần trả sách quá hạn trước khi mượn thêm.'
    : !ruleStatus.withinLimit ? `Vượt hạn mức ${ruleStatus.maxAllowed} quyển. Hãy giảm số sách đã chọn.`
    : !selectedBookIds.length ? 'Nhấn dấu + để chọn ít nhất một quyển sách.'
    : '';

  function toggleBook(maSach: string, change: -1 | 1) {
    setSelectedBookIds((prev) => {
      if (change === 1) return [...prev, maSach];
      const index = prev.lastIndexOf(maSach);
      return index < 0 ? prev : prev.filter((_, itemIndex) => itemIndex !== index);
    });
  }

  function handleQuickScan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = scanCode.trim().toUpperCase();
    if (!code) return;
    const match = books.find((b) => b.MaSach.toUpperCase() === code);
    if (!match) {
      toast.error(`Không tìm thấy mã sách "${code}".`);
      return;
    }
    if (match.TinhTrang !== 'Có sẵn') {
      toast.error(`Sách "${match.TenSach}" (${match.MaSach}) hiện đang được mượn.`);
      return;
    }
    const currentCount = selectedBookIds.filter((id) => id === match.MaSach).length;
    if (currentCount < (match.SoBanSaoSanSang ?? 1)) {
      setSelectedBookIds((prev) => [...prev, match.MaSach]);
      toast.success(`Đã thêm ${match.MaSach} – ${match.TenSach}`);
    } else {
      toast.error(`Đã chọn hết ${match.SoBanSaoSanSang ?? 1} bản sao đang sẵn sàng.`);
    }
    setScanCode('');
    scanInputRef.current?.focus();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || blockedReason) return;
    setSubmitting(true);
    try {
      await onCreateLoan(selectedReaderId, ngayMuon, selectedBookIds);
      setSelectedBookIds([]);
      scanInputRef.current?.focus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lập phiếu mượn.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SurfaceCard className="lg:col-span-5">
      <SurfaceCardHeader
        title="Thông tin phiếu mượn mới"
        description="Chọn độc giả, ngày mượn và các đầu sách đang có sẵn"
      />
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div>
          <FieldLabel htmlFor="pm-docgia" required>
            Độc giả mượn sách
          </FieldLabel>
          <SelectInput
            id="pm-docgia"
            value={selectedReaderId}
            onChange={(e) => {
              if (selectedReaderId) setSelectedBookIds([]);
              setSelectedReaderId(e.target.value);
            }}
          >
            <option value="">-- Chọn độc giả --</option>
            {readers.map((r) => (
              <option key={r.MaDocGia} value={r.MaDocGia}>
                {r.MaDocGia} – {r.HoTen} (Đang giữ {r.SoSachDangMuon || 0} quyển)
              </option>
            ))}
          </SelectInput>
        </div>

        <div>
          <FieldLabel htmlFor="pm-ngaymuon" required>
            Ngày mượn
          </FieldLabel>
          <TextInput
            id="pm-ngaymuon"
            type="date"
            required
            value={ngayMuon}
            onChange={(e) => setNgayMuon(e.target.value)}
          />
        </div>

        {selectedReader && ruleStatus ? (
          <LoanEligibilityBox
            reader={selectedReader}
            ruleStatus={ruleStatus}
            selectedCount={selectedBookIds.length}
          />
        ) : null}

        <LoanBookSelector
          availableBooks={availableBooks}
          selectedBookIds={selectedBookIds}
          scanCode={scanCode}
          bookSearch={bookSearch}
          scanInputRef={scanInputRef}
          onChangeScanCode={setScanCode}
          onScanKeyDown={handleQuickScan}
          onChangeBookSearch={setBookSearch}
          onToggleBook={toggleBook}
        />

        {blockedReason && <p role="status" id="loan-blocked" className="text-sm text-amber-800">{blockedReason}</p>}
        <Button
          type="submit"
          className="w-full"
          aria-describedby={blockedReason ? 'loan-blocked' : undefined}
          disabled={submitting || Boolean(blockedReason)}
        >
          <BookUp className="w-4 h-4" />
          {submitting ? 'Đang lập phiếu...' : 'Xác nhận cho mượn sách'}
        </Button>
      </form>
    </SurfaceCard>
  );
}

