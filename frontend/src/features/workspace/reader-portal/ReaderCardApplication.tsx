import * as React from 'react';
import { toast } from 'sonner';
import { authService, type CardApplication } from '../../../services/authService';
import { Button } from '../../../components/ui/button';
import { TextInput } from '../../../components/ui/input';

export function ReaderCardApplication({ onCardIssued }: { onCardIssued: (id: string, active: boolean) => void }) {
  const [checkedAt, setCheckedAt] = React.useState('');
  const [application, setApplication] = React.useState<CardApplication>();
  const [birthDate, setBirthDate] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(true);

  async function refresh(manual = false) {
    setBusy(true);
    setError('');
    try {
      const result = await authService.cardApplication();
      if (result.applicationStatus === 'APPROVED' && result.MaDocGia) {
        if (manual) toast.success(`Thư viện đã cấp thẻ ${result.MaDocGia}.`, { id: 'card-status' });
        onCardIssued(result.MaDocGia, Boolean(result.hasActiveCard));
        return;
      }
      setCheckedAt(new Date().toLocaleTimeString('vi-VN', { hour12: false }));
      if (manual && result.applicationStatus === 'PENDING') {
        toast.info('Đã kiểm tra. Hồ sơ của bạn vẫn đang chờ duyệt.', { id: 'card-status' });
      } else if (manual) {
        toast.dismiss('card-status');
      }
      setApplication(result);
      setBirthDate(result.NgaySinh || '');
      setAddress(result.DiaChi || '');
    } catch {
      setError('Không tải được hồ sơ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  React.useEffect(() => { void refresh(); }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      setApplication(await authService.applyForCard(birthDate, address.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được hồ sơ.');
    } finally {
      setBusy(false);
    }
  }

  const status = application?.applicationStatus;
  return (
    <section className="mx-auto max-w-xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold text-slate-900">Thẻ độc giả</h1>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {status === 'APPROVED' ? (
        <Button onClick={() => window.location.reload()}>Đã cấp thẻ · Xem thẻ của tôi</Button>
      ) : !status || status === 'PENDING' ? (
        <>
          {status && <p role="status">Hồ sơ đang chờ duyệt. Thư viện sẽ gửi kết quả qua email. Bạn vẫn có thể tra cứu sách trong lúc chờ.</p>}
          {status && checkedAt && !error && (
            <p className="text-sm text-slate-600" aria-live="polite">Đã kiểm tra lúc {checkedAt}</p>
          )}
          <Button variant="primary" disabled={busy} onClick={() => void refresh(true)}>{busy ? 'Đang kiểm tra…' : 'Kiểm tra trạng thái'}</Button>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-5 text-sm">
          <p className="leading-6 text-slate-600">Bạn đã có thể tra cứu sách. Đăng ký thẻ để mượn sách, đặt trước và đặt phòng học nhóm.</p>
          {status === 'REJECTED' && (
            <div className="rounded-xl bg-amber-50 p-4 text-amber-900">
              <strong>Hồ sơ bị từ chối</strong>
              <p className="break-words">{application?.rejectionReason}</p>
            </div>
          )}
          <label className="block space-y-2">Ngày sinh
            <TextInput type="date" required value={birthDate} onChange={e => setBirthDate(e.target.value)} />
          </label>
          <label className="block space-y-2">Địa chỉ liên hệ
            <TextInput required minLength={2} maxLength={300} value={address} onChange={e => setAddress(e.target.value)} />
          </label>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Đang gửi…' : status === 'REJECTED' ? 'Gửi lại hồ sơ' : 'Đăng ký thẻ độc giả'}
          </Button>
        </form>
      )}
    </section>
  );
}
