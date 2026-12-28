import * as React from 'react';
import { toast } from 'sonner';
import { Card, CardBody } from '../../../components/ui/card';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { adminService } from '../../../services/adminService';
import { circulationService } from '../../../services/circulationService';
import { operationalService } from '../../../services/operationalService';
import { reservationService } from '../../../services/reservationService';
import { formatDateVn, todayIsoDate } from '../../../services/rules/dateUtils';
import type { DatTruoc } from '../../../types/portal';
import { ReaderHistoryTables } from './ReaderHistoryTables';
import { ReaderReservationsCard } from './ReaderReservationsCard';

export function ReaderLoansPage() {
  const [profile, setProfile] = React.useState<Awaited<ReturnType<typeof adminService.getReaderProfile>> | null>(null);
  const [reservations, setReservations] = React.useState<DatTruoc[]>([]);
  const [hasActiveCard, setHasActiveCard] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    try {
      const [readerProfile, rows, card] = await Promise.all([
        adminService.getReaderProfile(), reservationService.list(), operationalService.cardState(),
      ]);
      setProfile(readerProfile);
      setReservations(rows);
      setHasActiveCard(Boolean(card.currentCard && readerProfile.docGia && readerProfile.docGia.NgayHetHan >= todayIsoDate()));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không tải được thông tin mượn trả.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  async function renewLoanItem(id: number) {
    try {
      const result = await circulationService.renewLoanItem(id);
      toast.success(`Đã gia hạn đến ${formatDateVn(result.HanTraMoi)} (lần ${result.SoLanGiaHan}/2).`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể gia hạn sách.');
    }
  }

  async function cancelReservation(id: string) {
    try {
      await reservationService.cancel(id);
      toast.success(`Đã hủy phiếu đặt trước ${id}.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể hủy phiếu đặt trước.');
    }
  }

  if (loading) return <Card><CardBody className="p-8 text-center text-sm text-slate-500">Đang tải lịch sử mượn trả...</CardBody></Card>;
  if (!profile?.docGia) return <Card><CardBody className="p-8 text-center text-sm text-slate-600">Tài khoản chưa được liên kết với thẻ độc giả. Hãy hoàn tất đăng ký thẻ trước.</CardBody></Card>;

  return <div className="space-y-6">
    <WorkspacePageHeader eyebrow="Độc giả" title="Mượn trả sách" description="Theo dõi sách đang mượn, lịch sử trả, tiền phạt và phiếu đặt trước." />
    <ReaderHistoryTables
      lichSuMuon={profile.lichSuMuon}
      phieuThuPhat={profile.phieuThuPhat}
      today={todayIsoDate()}
      isCardExpired={profile.docGia.NgayHetHan < todayIsoDate()}
      onRenewLoan={hasActiveCard ? renewLoanItem : undefined}
    />
    <ReaderReservationsCard reservations={reservations} onCancel={cancelReservation} />
  </div>;
}
