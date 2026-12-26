import * as React from 'react';
import { Check, RefreshCw, UserRoundCheck, UserRoundX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { ConfirmDialog } from '../../../components/ui/dialog';
import { SelectInput, TextInput } from '../../../components/ui/input';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { authService, type ReaderRegistrationRequest, type UnlinkedReaderAccount } from '../../../services/authService';
import { readerService } from '../../../services/readerService';
import { formatDateVn } from '../../../services/rules/dateUtils';
import type { LoaiDocGia } from '../../../types/library';

export function ReaderRegistrationsPage() {
  const [requests, setRequests] = React.useState<ReaderRegistrationRequest[]>([]);
  const [unlinkedAccounts, setUnlinkedAccounts] = React.useState<UnlinkedReaderAccount[]>([]);
  const [readerTypes, setReaderTypes] = React.useState<LoaiDocGia[]>([]);
  const [selectedTypes, setSelectedTypes] = React.useState<Record<string, string>>({});
  const [accountDetails, setAccountDetails] = React.useState<Record<number, { readerTypeId: string; birthDate: string; address: string }>>({});
  const [loading, setLoading] = React.useState(true);
  const [busyEmail, setBusyEmail] = React.useState('');
  const [rejecting, setRejecting] = React.useState<ReaderRegistrationRequest | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [pending, accounts, types] = await Promise.all([
        authService.listReaderRegistrations(),
        authService.listUnlinkedReaderAccounts(),
        readerService.listTypes(),
      ]);
      setRequests(pending);
      setUnlinkedAccounts(accounts);
      setReaderTypes(types);
      setSelectedTypes((current) => Object.fromEntries(
        pending.map((request) => [request.Email, current[request.Email] || types[0]?.MaLoaiDocGia || '']),
      ));
      setAccountDetails((current) => Object.fromEntries(accounts.map((account) => [
        account.MaTaiKhoan,
        current[account.MaTaiKhoan] || { readerTypeId: types[0]?.MaLoaiDocGia || '', birthDate: '', address: '' },
      ])));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tải hồ sơ đăng ký.');
    } finally {
      setLoading(false);
    }
  }, []);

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
        ? `Đã duyệt và liên kết thẻ ${result.readerId}; email đã được gửi.`
        : `Đã liên kết thẻ ${result.readerId}; email thông báo chưa gửi được.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể duyệt liên kết thẻ.');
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
        ? `Đã duyệt và tạo thẻ ${result.readerId}; email đã được gửi.`
        : `Đã duyệt và tạo thẻ ${result.readerId}, nhưng gửi email chưa thành công.`);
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
      const result = await authService.rejectReaderRegistration(request.Email);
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
      <WorkspacePageHeader
        eyebrow="Hồ sơ độc giả"
        title="Duyệt đăng ký độc giả"
        description="Tài khoản đăng ký mới dùng được ngay. Admin hoặc thủ thư duyệt riêng việc cấp thẻ trong danh sách tài khoản chưa có thẻ bên dưới."
        actions={<Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="gap-1.5"><RefreshCw className="h-4 w-4" /> Làm mới</Button>}
      />
      <Card>
        <CardHeader title={`Hồ sơ đăng ký email cũ (${requests.length})`} description="Các yêu cầu tạo trước khi đổi sang luồng đăng nhập ngay. Tài khoản đăng ký mới sẽ xuất hiện ở danh sách chưa có thẻ bên dưới." />
        <CardBody className="p-0">
          {loading ? <div className="p-8 text-center text-sm text-slate-500">Đang tải hồ sơ...</div> : requests.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">Chưa có hồ sơ nào đã xác nhận email đang chờ duyệt.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr><th className="px-4 py-3">Người đăng ký</th><th className="px-4 py-3">Ngày sinh</th><th className="px-4 py-3">Địa chỉ</th><th className="px-4 py-3">Loại thẻ</th><th className="px-4 py-3">Xác nhận email</th><th className="px-4 py-3 text-right">Thao tác</th></tr>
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
                      <td className="px-4 py-3 text-xs"><span className={request.emailVerifiedAt ? 'text-emerald-700' : 'text-amber-700'}>{request.emailVerifiedAt ? `Đã xác nhận · ${formatDateVn(request.emailVerifiedAt)}` : 'Chưa xác nhận email'}</span></td>
                      <td className="px-4 py-3"><div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => void approve(request)} disabled={busyEmail === request.Email || !readerTypes.length} className="gap-1"><Check className="h-4 w-4" /> Duyệt & cấp thẻ</Button>
                        <Button size="sm" variant="outline" onClick={() => setRejecting(request)} disabled={Boolean(busyEmail)} className="gap-1"><UserRoundX className="h-4 w-4" /> Từ chối</Button>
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
      <ConfirmDialog
        open={Boolean(rejecting)}
        onOpenChange={(open) => { if (!open && !busyEmail) setRejecting(null); }}
        title="Từ chối hồ sơ đăng ký?"
        description={rejecting ? `Hồ sơ của ${rejecting.HoTen} sẽ bị gỡ khỏi danh sách chờ và người đăng ký sẽ nhận email thông báo.` : ''}
        confirmLabel="Từ chối hồ sơ"
        onConfirm={reject}
        loading={Boolean(busyEmail)}
      />
    </div>
  );
}
