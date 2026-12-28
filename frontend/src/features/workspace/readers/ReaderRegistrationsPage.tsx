import * as React from 'react';
import { Check, Plus, RefreshCw, UserRoundCheck, UserRoundX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { ModalDialog } from '../../../components/ui/dialog';
import { SelectInput, TextInput } from '../../../components/ui/input';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { authService, type PendingAccountApproval, type ReaderRegistrationRequest, type UnlinkedReaderAccount } from '../../../services/authService';
import { operationalService, type CardQueueItem } from '../../../services/operationalService';
import { readerService } from '../../../services/readerService';
import { formatDateVn } from '../../../services/rules/dateUtils';
import type { LoaiDocGia } from '../../../types/library';

export function ReaderRegistrationsPage({ onCountChange, embedded = false }: { onCountChange: (count: number) => void; embedded?: boolean }) {
  const [unlinkedAccounts, setUnlinkedAccounts] = React.useState<UnlinkedReaderAccount[]>([]);
  const [accountDetails, setAccountDetails] = React.useState<Record<number, { readerTypeId: string; birthDate: string; address: string }>>({});
  const [queue, setQueue] = React.useState<CardQueueItem[]>([]);
  const [decision, setDecision] = React.useState<{ item: CardQueueItem; approve: boolean } | null>(null);
  const [note, setNote] = React.useState('');
  const [requests, setRequests] = React.useState<ReaderRegistrationRequest[]>([]);
  const [pendingAccounts, setPendingAccounts] = React.useState<PendingAccountApproval[]>([]);
  const [readerTypes, setReaderTypes] = React.useState<LoaiDocGia[]>([]);
  const [selectedTypes, setSelectedTypes] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(true);
  const [busyEmail, setBusyEmail] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [rejecting, setRejecting] = React.useState<ReaderRegistrationRequest | null>(null);
  const [createAccountOpen, setCreateAccountOpen] = React.useState(false);
  const [newAccount, setNewAccount] = React.useState({ HoTen: '', Email: '' });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [pending, pendingAccountRows, types, items, accounts] = await Promise.all([
        authService.listReaderRegistrations(),
        authService.listPendingAccountApprovals(),
        readerService.listTypes(),
        operationalService.cardQueue(),
        authService.listUnlinkedReaderAccounts(),
      ]);
      setRequests(pending);
      setPendingAccounts(pendingAccountRows);
      setUnlinkedAccounts(accounts);
      setAccountDetails((current) => Object.fromEntries(accounts.map((account) => [
        account.MaTaiKhoan,
        current[account.MaTaiKhoan] || { readerTypeId: types[0]?.MaLoaiDocGia || '', birthDate: '', address: '' },
      ])));

      const cardReissues = items.filter(item => item.cardAction === 'LOST');
      setQueue(cardReissues);
      onCountChange(pending.length + pendingAccountRows.length + cardReissues.length);
      setReaderTypes(types);
      setSelectedTypes((current) => Object.fromEntries(
        pending.map((request) => [request.Email, current[request.Email] || types[0]?.MaLoaiDocGia || '']),
      ));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tải hồ sơ đăng ký.');
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  React.useEffect(() => {
    if (busyEmail || loading || rejecting || decision) return;
    let active = true;
    async function checkQueue() {
      if (document.hidden) return;
      try {
        const count = await authService.pendingCardCount();
        if (!active) return;
        if (count !== requests.length + pendingAccounts.length + queue.length) return void await load();
        // A loss report can replace a renewal without changing the total.
        if (queue.length) {
          const items = (await operationalService.cardQueue()).filter(item => item.cardAction === 'LOST');
          if (active && items.some((item, i) => item.queueId !== queue[i]?.queueId)) await load();
        }
      } catch {
        // The manual refresh button remains available.
      }
    }
    const timer = window.setInterval(checkQueue, 30000);
    document.addEventListener('visibilitychange', checkQueue);
    window.addEventListener('focus', checkQueue);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkQueue);
      window.removeEventListener('focus', checkQueue);
    };
  }, [busyEmail, loading, rejecting, decision, requests.length, pendingAccounts.length, queue, load]);

  async function decide() {
    if (!decision) return;
    setBusyEmail(decision.item.readerCode);
    try {
      await operationalService.decideCard(decision.item.queueId, decision.approve, note.trim());
      toast.success(!decision.approve ? 'Đã từ chối gia hạn.' : decision.item.cardAction === 'LOST' ? 'Đã cấp lại thẻ.' : 'Đã gia hạn thẻ.');
      setDecision(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không xử lý được yêu cầu.');
    } finally {
      setBusyEmail('');
    }
  }

  async function approveAccount(account: UnlinkedReaderAccount) {
    const details = accountDetails[account.MaTaiKhoan];
    if (!details?.readerTypeId || !details.birthDate || details.address.trim().length < 2) {
      toast.error('Nhập ngày sinh, địa chỉ và chọn loại độc giả trước khi duyệt.');
      return;
    }
    setBusyEmail(account.Email);
    try {
      const result = await authService.approveUnlinkedReaderAccount(account.MaTaiKhoan, { ...details, address: details.address.trim() });
      toast.success(result.emailSent
        ? `Đã duyệt và liên kết thẻ ${result.MaDocGia}; email đã được gửi.`
        : `Đã liên kết thẻ ${result.MaDocGia}; email thông báo chưa gửi được.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể duyệt liên kết thẻ.');
    } finally {
      setBusyEmail('');
    }
  }

  async function approvePendingAccount(account: PendingAccountApproval) {
    setBusyEmail(account.Email);
    try {
      const result = await authService.approvePendingAccount(account.MaTaiKhoan);
      toast.success(result.emailSent
        ? `Đã duyệt tài khoản ${account.Email} và gửi email thông báo.`
        : `Đã duyệt tài khoản ${account.Email}; email thông báo chưa gửi được.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể duyệt tài khoản.');
    } finally {
      setBusyEmail('');
    }
  }

  async function createReaderAccount(event: React.FormEvent) {
    event.preventDefault();
    setBusyEmail('new-reader-account');
    try {
      const result = await authService.createReaderAccount({ HoTen: newAccount.HoTen.trim(), Email: newAccount.Email.trim() });
      toast.success(result.emailSent
        ? 'Đã tạo tài khoản chờ xác nhận và gửi email. Mật khẩu ban đầu: 123456789.'
        : 'Đã tạo tài khoản chờ xác nhận, nhưng email chưa gửi được. Hãy thử gửi lại sau.');
      setNewAccount({ HoTen: '', Email: '' });
      setCreateAccountOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tạo tài khoản độc giả.');
    } finally {
      setBusyEmail('');
    }
  }

  async function resendReaderInvite(account: PendingAccountApproval) {
    setBusyEmail(account.Email);
    try {
      const result = await authService.resendReaderAccountActivation(account.MaTaiKhoan);
      toast.success(result.emailSent ? `Đã gửi lại email xác nhận đến ${account.Email}.` : 'Gửi email chưa thành công.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể gửi lại email.');
    } finally {
      setBusyEmail('');
    }
  }

  React.useEffect(() => { void load(); }, [load]);

  async function approve(request: ReaderRegistrationRequest) {
    const readerTypeId = selectedTypes[request.Email];
    if (!readerTypeId) {
      toast.error('Chọn loại độc giả trước khi duyệt hồ sơ.');
      return;
    }
    setBusyEmail(request.Email);
    try {
      const result = await authService.approveReaderRegistration(request.Email, readerTypeId);
      toast.success(result.emailSent
        ? `Đã duyệt và tạo thẻ ${result.MaDocGia}; email đã được gửi.`
        : `Đã duyệt và tạo thẻ ${result.MaDocGia}, nhưng gửi email chưa thành công.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể duyệt hồ sơ.');
    } finally {
      setBusyEmail('');
    }
  }

  async function reject() {
    if (!rejecting) return;
    const request = rejecting;
    setBusyEmail(request.Email);
    try {
      const result = await authService.rejectReaderRegistration(request.Email, reason.trim());
      toast.success(result.emailSent ? 'Đã từ chối hồ sơ và gửi email thông báo.' : 'Đã từ chối hồ sơ; gửi email chưa thành công.');
      setRejecting(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể từ chối hồ sơ.');
    } finally {
      setBusyEmail('');
    }
  }

  return (
    <div className="space-y-6">
      {!embedded && <WorkspacePageHeader
        eyebrow="Hồ sơ độc giả"
        title="Duyệt thẻ độc giả"
        description="Duyệt để cấp thẻ cho tài khoản hiện có. Nếu từ chối, hãy nêu rõ lý do để độc giả sửa và gửi lại."
        actions={<div className="flex gap-2"><Button size="sm" onClick={() => setCreateAccountOpen(true)} className="gap-1.5"><Plus className="h-4 w-4" /> Tạo tài khoản độc giả</Button><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="gap-1.5"><RefreshCw className="h-4 w-4" /> Làm mới</Button></div>}
      />}
      {embedded && <div className="flex justify-end">
        <div className="flex gap-2"><Button size="sm" onClick={() => setCreateAccountOpen(true)} className="gap-1.5"><Plus className="h-4 w-4" /> Tạo tài khoản độc giả</Button><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="gap-1.5"><RefreshCw className="h-4 w-4" /> Làm mới danh sách chờ</Button></div>
      </div>}
      <Card>
        <CardHeader title={`Tài khoản chờ xác nhận hoặc duyệt (${pendingAccounts.length})`} description="Tài khoản tự đăng ký cần thủ thư/admin duyệt; tài khoản do nhân viên tạo cần người dùng xác nhận email trước khi đăng nhập." />
        <CardBody className="p-0">
          {loading ? <div className="p-8 text-center text-sm text-slate-500">Đang tải tài khoản...</div> : pendingAccounts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Không có tài khoản nào đang chờ xác nhận hoặc duyệt.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr><th className="px-4 py-3">Người dùng</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Ngày tạo</th><th className="px-4 py-3 text-right">Thao tác</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingAccounts.map((account) => <tr key={account.MaTaiKhoan}>
                    <td className="px-4 py-3"><div className="font-medium text-slate-900">{account.HoTen}</div><div className="text-xs text-slate-500">{account.Email}</div></td>
                    <td className="px-4 py-3"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">{account.TrangThai === 'PENDING' ? 'Chờ xác nhận email' : 'Chờ duyệt'}</span></td>
                    <td className="px-4 py-3 text-slate-600">{formatDateVn(account.NgayTao)}</td>
                    <td className="px-4 py-3 text-right">{account.TrangThai === 'PENDING'
                      ? <Button size="sm" variant="outline" onClick={() => void resendReaderInvite(account)} disabled={Boolean(busyEmail)} className="gap-1"><RefreshCw className="h-4 w-4" /> Gửi lại email</Button>
                      : <Button size="sm" onClick={() => void approvePendingAccount(account)} disabled={Boolean(busyEmail)} className="gap-1"><Check className="h-4 w-4" /> Duyệt tài khoản</Button>}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
      <ModalDialog open={createAccountOpen} onOpenChange={(open) => { if (!busyEmail) setCreateAccountOpen(open); }} title="Tạo tài khoản độc giả" description="Hệ thống gửi email xác nhận đến độc giả. Mật khẩu ban đầu là 123456789; sau khi xác nhận, độc giả có thể đăng nhập và được đưa vào danh sách lập thẻ.">
        <form className="space-y-4" onSubmit={createReaderAccount}>
          <label className="block text-sm font-medium">Họ và tên<TextInput className="mt-1" required minLength={2} value={newAccount.HoTen} onChange={(event) => setNewAccount((current) => ({ ...current, HoTen: event.target.value }))} /></label>
          <label className="block text-sm font-medium">Email<TextInput className="mt-1" type="email" required value={newAccount.Email} onChange={(event) => setNewAccount((current) => ({ ...current, Email: event.target.value }))} /></label>
          <div className="flex justify-end"><Button type="submit" disabled={Boolean(busyEmail)}>{busyEmail === 'new-reader-account' ? 'Đang tạo...' : 'Tạo và gửi email'}</Button></div>
        </form>
      </ModalDialog>
      {queue.length > 0 && (
        <Card>
          <CardHeader title={`Cấp lại thẻ báo mất (${queue.length})`} description="Xác minh giấy tờ tại quầy trước khi cấp lại thẻ bị mất. Yêu cầu gia hạn nằm ở mục riêng trên navigation." />
          <CardBody className="divide-y divide-slate-100">
            {queue.map(item => (
              <div key={item.queueId} className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
                <div>
                  <p className="font-semibold">{item.applicantName} · {item.readerCode}</p>
                  <p className="text-slate-600">{item.physicalCard} · Hạn {formatDateVn(item.currentExpiry)} · Gửi lúc {item.sentTime}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={!!busyEmail} onClick={() => { setNote(''); setDecision({ item, approve: true }); }}>
                    Cấp lại thẻ bị mất
                  </Button>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      )}
      <ModalDialog open={!!decision} onOpenChange={open => { if (!open && !busyEmail) setDecision(null); }}
        title={decision?.item.cardAction === 'LOST' ? 'Đã xác minh giấy tờ tại quầy?' : decision?.approve ? 'Xác nhận gia hạn?' : 'Từ chối gia hạn'}
        description={decision ? `${decision.item.applicantName} · ${decision.item.physicalCard}` : ''}>
        {decision && (
          <div className="space-y-4 text-sm">
            {decision.approve ? <p>{decision.item.cardAction === 'LOST'
              ? 'Thẻ mới giữ nguyên hạn sử dụng. Thẻ đã báo mất không thể dùng lại.'
              : 'Cộng 6 tháng từ ngày hết hạn hiện tại. Nếu thẻ đã hết hạn, cộng 6 tháng từ ngày duyệt.'}</p>
              : <textarea className="w-full rounded-lg border p-3" aria-label="Lý do từ chối gia hạn" placeholder="Lý do từ chối" maxLength={500}
                value={note} onChange={e => setNote(e.target.value)} />}
            <Button disabled={!!busyEmail || (!decision.approve && !note.trim())} onClick={decide}>
              {decision.item.cardAction === 'LOST' ? 'Đã xác minh, cấp lại thẻ' : decision.approve ? 'Xác nhận gia hạn' : 'Xác nhận từ chối'}
            </Button>
          </div>
        )}
      </ModalDialog>
      <Card>
        <CardHeader title={`Cấp thẻ lần đầu (${requests.length})`} description="Chọn loại độc giả trước khi duyệt để cấp thẻ phù hợp." />
        <CardBody className="p-0">
          {loading ? <div className="p-8 text-center text-sm text-slate-500">Đang tải hồ sơ...</div> : requests.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">Chưa có hồ sơ nào đang chờ duyệt.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr><th className="px-4 py-3">Người đăng ký</th><th className="px-4 py-3">Ngày sinh</th><th className="px-4 py-3">Địa chỉ</th><th className="px-4 py-3">Loại thẻ</th><th className="px-4 py-3">Ngày gửi</th><th className="px-4 py-3 text-right">Thao tác</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((request) => (
                    <tr key={request.Email}>
                      <td className="px-4 py-3"><div className="font-medium text-slate-900">{request.HoTen}</div><div className="text-xs text-slate-500">{request.Email}</div></td>
                      <td className="px-4 py-3 text-slate-700">{formatDateVn(request.NgaySinh)}</td>
                      <td className="max-w-[240px] px-4 py-3 text-slate-700">{request.DiaChi}</td>
                      <td className="w-52 px-4 py-3">
                        <SelectInput aria-label={`Loại độc giả của ${request.HoTen}`} value={selectedTypes[request.Email] || ''} onChange={(event) => setSelectedTypes((current) => ({ ...current, [request.Email]: event.target.value }))}>
                          {readerTypes.map((type) => <option key={type.MaLoaiDocGia} value={type.MaLoaiDocGia}>{type.TenLoaiDocGia} ({type.MaLoaiDocGia})</option>)}
                        </SelectInput>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{formatDateVn(request.NgayGui)}</td>
                      <td className="px-4 py-3"><div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => void approve(request)} disabled={busyEmail === request.Email || !readerTypes.length} className="gap-1"><Check className="h-4 w-4" /> Duyệt & cấp thẻ</Button>
                        <Button size="sm" variant="outline" onClick={() => { setReason(''); setRejecting(request); }} disabled={Boolean(busyEmail)} className="gap-1"><UserRoundX className="h-4 w-4" /> Từ chối</Button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={`Tài khoản chưa có thẻ độc giả (${unlinkedAccounts.length})`} description="Chọn loại độc giả, bổ sung ngày sinh và địa chỉ, sau đó duyệt để tạo thẻ và liên kết vào tài khoản hiện có." />
        <CardBody className="p-0">
          {loading ? <div className="p-8 text-center text-sm text-slate-500">Đang tải tài khoản...</div> : unlinkedAccounts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">Không có tài khoản độc giả nào đang thiếu thẻ.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1120px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr><th className="px-4 py-3">Tài khoản</th><th className="px-4 py-3">Ngày tạo</th><th className="px-4 py-3">Ngày sinh</th><th className="px-4 py-3">Địa chỉ</th><th className="px-4 py-3">Loại độc giả</th><th className="px-4 py-3 text-right">Thao tác</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unlinkedAccounts.map((account) => {
                    const details = accountDetails[account.MaTaiKhoan] || { readerTypeId: '', birthDate: '', address: '' };
                    return <tr key={account.MaTaiKhoan}>
                      <td className="px-4 py-3"><div className="font-medium text-slate-900">{account.HoTen}</div><div className="text-xs text-slate-500">{account.Email}</div></td>
                      <td className="px-4 py-3 text-slate-600">{formatDateVn(account.NgayTao)}</td>
                      <td className="w-40 px-4 py-3"><TextInput aria-label={`Ngày sinh của ${account.HoTen}`} type="date" value={details.birthDate} onChange={(event) => setAccountDetails((current) => ({ ...current, [account.MaTaiKhoan]: { ...details, birthDate: event.target.value } }))} /></td>
                      <td className="w-56 px-4 py-3"><TextInput aria-label={`Địa chỉ của ${account.HoTen}`} placeholder="Nhập địa chỉ" value={details.address} onChange={(event) => setAccountDetails((current) => ({ ...current, [account.MaTaiKhoan]: { ...details, address: event.target.value } }))} /></td>
                      <td className="w-52 px-4 py-3"><SelectInput aria-label={`Loại độc giả của ${account.HoTen}`} value={details.readerTypeId} onChange={(event) => setAccountDetails((current) => ({ ...current, [account.MaTaiKhoan]: { ...details, readerTypeId: event.target.value } }))}><option key="reader-type-placeholder" value="">Chọn loại độc giả</option>{readerTypes.map((type) => <option key={type.MaLoaiDocGia} value={type.MaLoaiDocGia}>{type.TenLoaiDocGia} ({type.MaLoaiDocGia})</option>)}</SelectInput></td>
                      <td className="px-4 py-3 text-right"><Button size="sm" onClick={() => void approveAccount(account)} disabled={busyEmail === account.Email || !readerTypes.length} className="gap-1"><UserRoundCheck className="h-4 w-4" /> Duyệt & liên kết thẻ</Button></td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
      <ModalDialog
        open={Boolean(rejecting)}
        onOpenChange={(open) => { if (!open && !busyEmail) setRejecting(null); }}
        title="Từ chối hồ sơ đăng ký?"
        description={rejecting ? `Gửi lý do cho ${rejecting.HoTen} qua email và trang cá nhân.` : ''}
      >
        <label className="block text-sm">Lý do từ chối
          <textarea className="mt-2 w-full rounded-lg border p-3" maxLength={500} rows={4}
            required value={reason} onChange={e => setReason(e.target.value)} />
        </label>
        <Button disabled={!reason.trim() || Boolean(busyEmail)} onClick={reject}>Từ chối hồ sơ</Button>
      </ModalDialog>
    </div>
  );
}
