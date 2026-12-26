import * as React from 'react';
import { Check, RefreshCw, UserRoundX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { ConfirmDialog } from '../../../components/ui/dialog';
import { SelectInput } from '../../../components/ui/input';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { authService, type ReaderRegistrationRequest } from '../../../services/authService';
import { readerService } from '../../../services/readerService';
import { formatDateVn } from '../../../services/rules/dateUtils';
import type { LoaiDocGia } from '../../../types/library';

export function ReaderRegistrationsPage() {
  const [requests, setRequests] = React.useState<ReaderRegistrationRequest[]>([]);
  const [readerTypes, setReaderTypes] = React.useState<LoaiDocGia[]>([]);
  const [selectedTypes, setSelectedTypes] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(true);
  const [busyEmail, setBusyEmail] = React.useState('');
  const [rejecting, setRejecting] = React.useState<ReaderRegistrationRequest | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [pending, types] = await Promise.all([
        authService.listReaderRegistrations(),
        readerService.listTypes(),
      ]);
      setRequests(pending);
      setReaderTypes(types);
      setSelectedTypes((current) => Object.fromEntries(
        pending.map((request) => [request.email, current[request.email] || types[0]?.MaLoaiDocGia || '']),
      ));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tải hồ sơ đăng ký.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  async function approve(request: ReaderRegistrationRequest) {
    const readerTypeId = selectedTypes[request.email];
    if (!readerTypeId) {
      toast.error('Chọn loại độc giả trước khi duyệt hồ sơ.');
      return;
    }
    setBusyEmail(request.email);
    try {
      const result = await authService.approveReaderRegistration(request.email, readerTypeId);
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
    setBusyEmail(request.email);
    try {
      const result = await authService.rejectReaderRegistration(request.email);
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
        description="Hồ sơ đã xác nhận email sẽ chờ admin hoặc thủ thư duyệt. Khi duyệt, hệ thống tạo tài khoản và thẻ độc giả cùng lúc."
        actions={<Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="gap-1.5"><RefreshCw className="h-4 w-4" /> Làm mới</Button>}
      />
      <Card>
        <CardHeader title={`Hồ sơ đang chờ (${requests.length})`} description="Chọn loại độc giả trước khi duyệt để cấp thẻ phù hợp." />
        <CardBody className="p-0">
          {loading ? <div className="p-8 text-center text-sm text-slate-500">Đang tải hồ sơ...</div> : requests.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">Chưa có hồ sơ nào đã xác nhận email đang chờ duyệt.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr><th className="px-4 py-3">Người đăng ký</th><th className="px-4 py-3">Ngày sinh</th><th className="px-4 py-3">Địa chỉ</th><th className="px-4 py-3">Loại thẻ</th><th className="px-4 py-3">Đã xác nhận email</th><th className="px-4 py-3 text-right">Thao tác</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((request) => (
                    <tr key={request.email}>
                      <td className="px-4 py-3"><div className="font-medium text-slate-900">{request.HoTen}</div><div className="text-xs text-slate-500">{request.email}</div></td>
                      <td className="px-4 py-3 text-slate-700">{formatDateVn(request.NgaySinh)}</td>
                      <td className="max-w-[240px] px-4 py-3 text-slate-700">{request.DiaChi}</td>
                      <td className="w-52 px-4 py-3">
                        <SelectInput aria-label={`Loại độc giả của ${request.HoTen}`} value={selectedTypes[request.email] || ''} onChange={(event) => setSelectedTypes((current) => ({ ...current, [request.email]: event.target.value }))}>
                          {readerTypes.map((type) => <option key={type.MaLoaiDocGia} value={type.MaLoaiDocGia}>{type.TenLoaiDocGia} ({type.MaLoaiDocGia})</option>)}
                        </SelectInput>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{formatDateVn(request.emailVerifiedAt)}</td>
                      <td className="px-4 py-3"><div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => void approve(request)} disabled={busyEmail === request.email || !readerTypes.length} className="gap-1"><Check className="h-4 w-4" /> Duyệt & cấp thẻ</Button>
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
