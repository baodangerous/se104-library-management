import * as React from 'react';
import { BookUp, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { reservationService } from '../../../services/reservationService';
import type { DatTruoc } from '../../../types/portal';
import { todayIsoDate } from '../../../services/rules/dateUtils';
import { LoanFormCard } from './LoanFormCard';
import { LoanHistoryList } from './LoanHistoryList';
import { LoanEditModal } from './LoanEditModal';
import { ReservationsQueueCard } from './ReservationsQueueCard';
import { useLoans } from './useLoans';

export function LoansPage() {
  const { readers, books, loans, thamSo, loading, createLoan, renewLoanItem, updateLoan } = useLoans();
  const [reservations, setReservations] = React.useState<DatTruoc[]>([]);
  const [activeView, setActiveView] = React.useState<'manual' | 'slips'>('manual');
  const [editingLoan, setEditingLoan] = React.useState<import('../../../types/library').PhieuMuon | null>(null);

  const loadReservations = React.useCallback(() => {
    reservationService.list().then(setReservations).catch(() => {});
  }, []);

  React.useEffect(() => {
    loadReservations();
  }, [loadReservations, loans.length]);

  async function handleCancelReservation(maDatTruoc: string) {
    try {
      await reservationService.cancel(maDatTruoc);
      toast.success(`Đã hủy phiếu đặt trước ${maDatTruoc}.`);
      loadReservations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể hủy đặt trước.');
    }
  }

  async function handleConfirmReservation(reservation: DatTruoc) {
    try {
      await createLoan(reservation.MaDocGia, todayIsoDate(), [reservation.MaSach]);
      loadReservations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xác nhận cho mượn sách.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">Cho mượn sách</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          {thamSo
            ? `Tối đa ${thamSo.SoSachMuonToiDa} quyển/độc giả · Hạn mượn ${thamSo.SoNgayMuonToiDa} ngày · Áp dụng cho thẻ còn hạn và không có sách quá hạn.`
            : 'Kiểm tra đủ điều kiện lưu thông trước khi xác nhận cho mượn.'}
        </p>
      </div>

      <div className="border-b border-slate-200">
        <div role="tablist" aria-label="Nội dung cho mượn sách" className="flex gap-2 overflow-x-auto">
          <button
            type="button"
            role="tab"
            id="loan-tab-manual"
            aria-selected={activeView === 'manual'}
            aria-controls="loan-panel-manual"
            onClick={() => setActiveView('manual')}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors ${activeView === 'manual' ? 'border-[#0054A6] text-[#0054A6]' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            <BookUp className="h-4 w-4" /> Nhập thông tin thủ công
          </button>
          <button
            type="button"
            role="tab"
            id="loan-tab-slips"
            aria-selected={activeView === 'slips'}
            aria-controls="loan-panel-slips"
            onClick={() => setActiveView('slips')}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors ${activeView === 'slips' ? 'border-[#0054A6] text-[#0054A6]' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            <FileText className="h-4 w-4" /> Phiếu mượn ({loans.length})
          </button>
        </div>
      </div>

      <section
        role="tabpanel"
        id="loan-panel-manual"
        aria-labelledby="loan-tab-manual"
        hidden={activeView !== 'manual'}
        className="max-w-5xl"
      >
        <LoanFormCard
          readers={readers}
          loans={loans}
          books={books}
          thamSo={thamSo}
          onCreateLoan={createLoan}
        />
      </section>
      <section
        role="tabpanel"
        id="loan-panel-slips"
        aria-labelledby="loan-tab-slips"
        hidden={activeView !== 'slips'}
      >
        <LoanHistoryList loans={loans} loading={loading} onRenewItem={renewLoanItem} onEditLoan={setEditingLoan} />
      </section>

      <LoanEditModal
        loan={editingLoan}
        readers={readers}
        books={books}
        onClose={() => setEditingLoan(null)}
        onSave={async (loan, readerId, loanDate, bookIds) => updateLoan(loan.MaPhieuMuon, readerId, loanDate, bookIds)}
      />

      <ReservationsQueueCard
        reservations={reservations}
        onCancel={handleCancelReservation}
        onConfirmLoan={handleConfirmReservation}
      />
    </div>
  );
}
