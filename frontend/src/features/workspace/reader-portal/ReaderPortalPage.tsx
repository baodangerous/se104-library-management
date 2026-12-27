import * as React from 'react';
import { Bell, BookCopy, CheckCheck, CreditCard, DoorOpen, GraduationCap, IdCard, KeyRound, Network, QrCode, ShieldAlert, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody } from '../../../components/ui/card';
import { QRCodeSVG } from 'qrcode.react';
import { ConfirmDialog, ModalDialog } from '../../../components/ui/dialog';
import { FieldLabel, SelectInput, TextInput } from '../../../components/ui/input';
import { adminService, type ReaderProfileData } from '../../../services/adminService';
import { circulationService } from '../../../services/circulationService';
import { operationalService, type CardState } from '../../../services/operationalService';
import { reservationService } from '../../../services/reservationService';
import { diffDaysIso, formatDateVn, todayIsoDate } from '../../../services/rules/dateUtils';
import type { Sach } from '../../../types/library';
import type { DatTruoc } from '../../../types/portal';
import { FeaturedBooksCarousel } from '../../portal/FeaturedBooksCarousel';
import { ChangePasswordModal } from '../ChangePasswordModal';
import type { NavPageId } from '../layout/navConfig';
import { ReaderCardSummary } from './ReaderCardSummary';
import { ReaderHistoryTables } from './ReaderHistoryTables';
import { ReaderReservationsCard } from './ReaderReservationsCard';

export function ReaderPortalPage({
  onCardStatus,
  canRenew = true,
  books = [],
  onSelectBook,
  onNavigate,
}: {
  onCardStatus: (id: string, active: boolean) => void;
  canRenew?: boolean;
  books?: Sach[];
  onSelectBook?: (book: Sach) => void;
  onNavigate: (page: NavPageId) => void;
}) {
  const [data, setData] = React.useState<ReaderProfileData | null>(null);
  const [reservations, setReservations] = React.useState<DatTruoc[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [changePwOpen, setChangePwOpen] = React.useState(false);
  const [payOpen, setPayOpen] = React.useState(false);
  const [payChannel, setPayChannel] = React.useState<'VNPay' | 'Momo' | 'ZaloPay'>('VNPay');
  const [payAmount, setPayAmount] = React.useState('');
  const [paying, setPaying] = React.useState(false);
  const [card, setCard] = React.useState<CardState>({});
  const [reportOpen, setReportOpen] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [qrOpen, setQrOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<{
    unreadCount: number;
    items: Array<{ MaTB: number; LoaiTB: string; TieuDe: string; NoiDung: string; ThoiGianGui: string; DaDoc: number }>;
  }>({ unreadCount: 0, items: [] });

  const loadProfile = React.useCallback(() => {
    setLoading(true);
    Promise.all([
      adminService.getReaderProfile(),
      reservationService.list(),
      operationalService.cardState(),
      operationalService.getNotifications().catch(() => ({ unreadCount: 0, items: [] })),
    ])
      .then(([profile, resList, state, notifs]) => {
        setCard(state);
        setData(profile);
        setReservations(resList);
        setNotifications(notifs);
      })
      .catch((err) =>
        toast.error(err instanceof Error ? err.message : 'Lỗi tải hồ sơ độc giả')
      )
      .finally(() => setLoading(false));
  }, []);

  async function submitCardAction(lost: boolean) {
    if (!data?.docGia || sending) return;
    setSending(true);
    try {
      if (lost) {
        if (!card.currentCard) return;
        await operationalService.reportLostCard(data.docGia.MaDocGia, card.currentCard);
        onCardStatus(data.docGia.MaDocGia, false);
        setReportOpen(false);
        setCard({ cardAction: 'LOST' });
        toast.success('Đã khóa thẻ mất. Vui lòng mang giấy tờ tùy thân đến quầy để cấp lại.');
      } else {
        await operationalService.renewCard(data.docGia.MaDocGia);
        setCard({ ...card, cardAction: 'RENEW', denialNote: undefined });
        toast.success('Đã gửi yêu cầu gia hạn đến quản trị viên.');
      }
      loadProfile();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không gửi được yêu cầu.');
    } finally {
      setSending(false);
    }
  }

  async function handleCancelReservation(maDatTruoc: string) {
    try {
      await reservationService.cancel(maDatTruoc);
      toast.success(`Đã hủy phiếu đặt trước ${maDatTruoc}.`);
      loadProfile();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể hủy đặt trước.');
    }
  }

  React.useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  async function handleRenewLoan(maChiTietMuon: number) {
    try {
      const res = await circulationService.renewLoanItem(maChiTietMuon);
      toast.success(
        `Gia hạn sách thành công đến ${formatDateVn(res.HanTraMoi)} (lần ${res.SoLanGiaHan}/2).`
      );
      loadProfile();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gia hạn sách.');
    }
  }

  const featuredBooks = React.useMemo(
    () =>
      [...books]
        .sort((a, b) => Number(Boolean(b.AnhBia)) - Number(Boolean(a.AnhBia)))
        .slice(0, 12),
    [books]
  );

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Đang tải thông tin thẻ độc giả...
      </div>
    );
  }

  if (!data || !data.docGia) {
    return (
      <Card>
        <CardBody className="py-10 text-center text-sm text-slate-500">
          Tài khoản chưa được liên kết với thẻ độc giả. Vui lòng liên hệ Quầy Thủ thư UIT.
        </CardBody>
      </Card>
    );
  }

  const today = todayIsoDate();
  const activeLoans = data.lichSuMuon.filter((l) => !l.DaTra);
  const overdueLoans = activeLoans.filter((l) => diffDaysIso(today, l.HanTra) > 0);
  const isExpired = data.docGia.NgayHetHan < today;
  const lost = card.cardAction === 'LOST';
  const pendingRenewal = card.cardAction === 'RENEW' && !card.denialNote;

  return (
    <div className="space-y-6">
      {/* Vibrant Student Portal Hero Banner */}
      <section
        className="relative overflow-hidden rounded-2xl border border-[#1556d6]/30 shadow-lg p-6 sm:p-8 text-white"
        style={{
          background: 'linear-gradient(135deg, #030a24 0%, #0a2b86 58%, #1556d6 100%)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
        <div className="pointer-events-none absolute -top-24 -right-20 w-72 h-72 rounded-full bg-[#4de1ff]/15 blur-3xl animate-pulse" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#6366f1]/20 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 border border-white/20 font-medium text-[#8fefff]">
                <IdCard className="w-3.5 h-3.5" />
                Thẻ {data.docGia.MaDocGia}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  isExpired || !card.currentCard
                    ? 'bg-rose-500/25 text-rose-100 border border-rose-300/30'
                    : 'bg-emerald-500/25 text-emerald-100 border border-emerald-300/30'
                }`}
              >
                {lost ? 'Đã báo mất' : !card.currentCard ? 'Thẻ bị khóa' : isExpired ? 'Thẻ hết hạn' : 'Đang hoạt động'} · HSD {formatDateVn(data.docGia.NgayHetHan)}
              </span>
              <button
                type="button"
                onClick={() => setChangePwOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white/95 font-medium transition-colors cursor-pointer"
              >
                <KeyRound className="w-3 h-3 text-[#4de1ff]" />
                Đổi mật khẩu
              </button>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              Xin chào, <span className="text-[#4de1ff]">{data.docGia.HoTen}</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#c3d6fa]">
              Tra cứu học liệu, gia hạn sách trực tuyến, đặt trước tài liệu, đăng ký phòng học nhóm A2.01 / A2.02 và theo dõi công nợ cá nhân.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('books')}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white text-[#0054A6] font-semibold text-xs shadow-sm hover:bg-sky-50 transition-colors cursor-pointer"
            >
              <BookCopy className="w-4 h-4 shrink-0" />
              <span>Tra cứu &amp; Đặt trước</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reader-services')}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs backdrop-blur-xs transition-colors cursor-pointer"
            >
              <DoorOpen className="w-4 h-4 shrink-0 text-[#4de1ff]" />
              <span>Đặt phòng &amp; Yêu cầu</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reader-majors')}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 text-white font-medium text-xs backdrop-blur-xs transition-colors cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 shrink-0 text-[#4de1ff]" />
              <span>Tài liệu theo ngành</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('knowledge-map')}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 border border-white/20 text-white font-medium text-xs backdrop-blur-xs transition-colors cursor-pointer"
            >
              <Network className="w-4 h-4 shrink-0 text-[#4de1ff]" />
              <span>Bản đồ tri thức</span>
            </button>
          </div>
        </div>
      </section>

      <ReaderCardSummary
        docGia={data.docGia}
        thamSo={data.thamSo}
        activeCount={activeLoans.length}
        overdueCount={overdueLoans.length}
        isExpired={isExpired}
        unavailable={!card.currentCard}
      />

      <div className="flex flex-wrap items-center gap-2">
        {data.docGia && data.docGia.TongNo > 0 && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (!data.docGia) return;
              setPayAmount(String(data.docGia.TongNo));
              setPayOpen(true);
            }}
            className="gap-1.5"
          >
            <CreditCard className="w-4 h-4" /> Thanh toán phạt trực tuyến ({data.docGia.TongNo.toLocaleString('vi-VN')} ₫)
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={!card.currentCard || isExpired}
          onClick={() => setQrOpen(true)} className="gap-1.5">
          <QrCode className="w-4 h-4" /> Thẻ QR điện tử
        </Button>
        <Button variant="outline" size="sm" disabled={sending || !card.currentCard || pendingRenewal}
          onClick={() => void submitCardAction(false)} className="gap-1.5">
          <IdCard className="w-4 h-4" /> {pendingRenewal ? 'Gia hạn đang chờ duyệt' : 'Yêu cầu gia hạn thẻ 6 tháng'}
        </Button>
        <Button variant="outline" size="sm" disabled={sending || !card.currentCard}
          onClick={() => setReportOpen(true)} className="gap-1.5 text-rose-600 border-rose-200 hover:bg-rose-50">
          <ShieldAlert className="w-4 h-4" /> Báo mất thẻ vật lý
        </Button>
      </div>
      {(lost || pendingRenewal || card.denialNote) && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p>{lost ? 'Thẻ cũ đã bị khóa. Mang giấy tờ tùy thân đến quầy thư viện để xác minh và nhận thẻ mới.'
            : card.denialNote ? 'Yêu cầu gia hạn bị từ chối. ' + card.denialNote
            : 'Đang chờ quản trị viên duyệt gia hạn 6 tháng. Hạn sử dụng hiện tại vẫn giữ nguyên.'}</p>
          <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Cập nhật trạng thái</Button>
        </div>
      )}
      <ConfirmDialog open={reportOpen} onOpenChange={setReportOpen} loading={sending}
        title="Xác nhận mất thẻ vật lý?"
        description={`Thẻ ${card.currentCard} sẽ bị khóa ngay, bao gồm mã QR và các dịch vụ cần thẻ. ${pendingRenewal ? 'Yêu cầu gia hạn đang chờ sẽ bị hủy. ' : ''}Bạn cần đến quầy với giấy tờ tùy thân để được cấp lại thẻ cùng hạn sử dụng.`}
        confirmLabel="Xác nhận báo mất" onConfirm={() => submitCardAction(true)} />

      {featuredBooks.length > 0 && onSelectBook ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0054A6] px-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Gợi ý giáo trình &amp; tài liệu nổi bật — bấm để xem chi tiết hoặc đặt trước</span>
          </div>
          <FeaturedBooksCarousel
            books={featuredBooks}
            onSelectBook={onSelectBook}
            onViewAll={() => onNavigate('books')}
          />
        </div>
      ) : null}

      <ReaderHistoryTables
        lichSuMuon={data.lichSuMuon}
        phieuThuPhat={data.phieuThuPhat}
        today={today}
        isCardExpired={isExpired}
        onRenewLoan={canRenew && card.currentCard && !isExpired ? handleRenewLoan : undefined}
      />

      <ReaderReservationsCard
        reservations={reservations}
        onCancel={handleCancelReservation}
      />

      {notifications.items.length > 0 && (
        <Card>
          <CardBody className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#0054A6]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Thông báo của bạn ({notifications.unreadCount} chưa đọc)
                </h3>
              </div>
              {notifications.unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await operationalService.markAllNotificationsRead();
                    loadProfile();
                  }}
                  className="text-xs gap-1"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Đánh dấu đã đọc hết
                </Button>
              )}
            </div>
            <div className="space-y-2">
              {notifications.items.slice(0, 6).map((n) => (
                <div
                  key={n.MaTB}
                  className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                    n.DaDoc
                      ? 'bg-slate-50/70 border-slate-200 text-slate-600'
                      : 'bg-[#EFF6FF] border-[#0054A6]/25 text-slate-900'
                  }`}
                >
                  <div>
                    <p className="font-semibold">{n.TieuDe}</p>
                    <p className="mt-0.5 text-slate-600">{n.NoiDung}</p>
                  </div>
                  {!n.DaDoc && (
                    <button
                      type="button"
                      onClick={async () => {
                        await operationalService.markNotificationRead(n.MaTB);
                        loadProfile();
                      }}
                      className="text-[11px] font-semibold text-[#0054A6] hover:underline shrink-0 cursor-pointer"
                    >
                      Đã đọc
                    </button>
                  )}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <ModalDialog open={qrOpen} onOpenChange={setQrOpen} title="Thẻ thư viện điện tử UIT">
        {data.docGia && (
          <div className="space-y-4 text-center">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-[#030a24] via-[#0a2b86] to-[#1556d6] text-white space-y-3">
              <div className="flex items-center justify-between text-xs opacity-90">
                <span className="font-bold tracking-wider uppercase">UIT LIBRARY PASS</span>
                <span className="font-mono">{data.docGia.MaDocGia}</span>
              </div>
              <p className="text-lg font-bold">{data.docGia.HoTen}</p>
              <div className="inline-block p-3 bg-white rounded-xl">
                {card.currentCard && <QRCodeSVG value={card.currentCard} size={160} marginSize={4} title="Mã QR thẻ độc giả" />}
                <p className="font-mono text-sm text-slate-800">{card.currentCard}</p>
              </div>
              <p className="text-xs font-mono text-[#c3d6fa]">
                Hiệu lực đến: {formatDateVn(data.docGia.NgayHetHan)}
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => setQrOpen(false)} className="w-full">
              Đóng thẻ
            </Button>
          </div>
        )}
      </ModalDialog>

      <ChangePasswordModal
        open={changePwOpen}
        username={data.docGia.Email || data.docGia.MaDocGia}
        onOpenChange={setChangePwOpen}
      />

      <ModalDialog open={payOpen} onOpenChange={(open) => !paying && setPayOpen(open)} title="Thanh toán tiền phạt trực tuyến" description="Giao dịch mô phỏng cho bản demo. Hệ thống ghi nhận giảm nợ ngay trong thư viện và lưu biên lai đối soát.">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!data.docGia || paying) return;
            const amount = Number(payAmount);
            if (!Number.isFinite(amount) || amount <= 0 || amount > data.docGia.TongNo) {
              toast.error('Số tiền thanh toán phải lớn hơn 0 và không vượt quá tổng nợ hiện tại.');
              return;
            }
            try {
              setPaying(true);
              const res = await operationalService.payOnline({
                MaDocGia: data.docGia.MaDocGia,
                KenhThanhToan: payChannel,
                SoTien: amount,
                MaGD_CongThanhToan: `${payChannel.toUpperCase()}-${Date.now()}`,
              });
              toast.success(`Thanh toán thành công (${res.MaGD}). Nợ còn lại: ${res.ConLai.toLocaleString('vi-VN')} ₫.`);
              setPayOpen(false);
              loadProfile();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : 'Thanh toán thất bại.');
            } finally {
              setPaying(false);
            }
          }}
          className="space-y-4"
        >
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">Tổng nợ hiện tại:</span>
              <span className="font-bold text-rose-700">{(data.docGia?.TongNo ?? 0).toLocaleString('vi-VN')} ₫</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Còn lại sau thanh toán:</span>
              <span className="font-semibold text-emerald-700">
                {Math.max(0, (data.docGia?.TongNo ?? 0) - (Number(payAmount) || 0)).toLocaleString('vi-VN')} ₫
              </span>
            </div>
          </div>

          <div>
            <FieldLabel required>Cổng thanh toán</FieldLabel>
            <SelectInput value={payChannel} onChange={(e) => setPayChannel(e.target.value as typeof payChannel)} disabled={paying}>
              <option value="VNPay">VNPay QR</option>
              <option value="Momo">Ví MoMo</option>
              <option value="ZaloPay">ZaloPay</option>
            </SelectInput>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <FieldLabel required>Số tiền thanh toán (VNĐ)</FieldLabel>
              {data.docGia && (
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => setPayAmount(String(data.docGia!.TongNo))}
                  className="text-xs font-medium text-[#0054A6] hover:underline cursor-pointer"
                >
                  Thanh toán toàn bộ
                </button>
              )}
            </div>
            <TextInput type="number" min={1000} max={data.docGia?.TongNo ?? 0} step={1000} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} disabled={paying} required />
          </div>

          {data.docGia && Number(payAmount) > 0 && Number(payAmount) <= data.docGia.TongNo && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-center">
              <QRCodeSVG
                value={`UIT-LIB|${payChannel}|${data.docGia.MaDocGia}|${Number(payAmount)}`}
                size={128}
                marginSize={2}
                title="Mã QR thanh toán tiền phạt"
              />
              <p className="text-[11px] text-slate-500">
                Quét mã bằng <span className="font-semibold text-slate-700">{payChannel}</span> · Nội dung:{' '}
                <span className="font-mono font-semibold text-slate-700">PHAT {data.docGia.MaDocGia}</span>
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={paying} onClick={() => setPayOpen(false)}>Huỷ</Button>
            <Button type="submit" variant="primary" disabled={paying}>
              {paying ? 'Đang xử lý...' : 'Xác nhận thanh toán'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

