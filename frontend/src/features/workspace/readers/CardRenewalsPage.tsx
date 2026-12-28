import * as React from 'react';
import { CalendarClock, Check, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Card, CardBody, CardHeader } from '../../../components/ui/card';
import { ConfirmDialog } from '../../../components/ui/dialog';
import { SelectInput } from '../../../components/ui/input';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { operationalService, type CardQueueItem } from '../../../services/operationalService';
import { readerService } from '../../../services/readerService';
import { formatDateVn } from '../../../services/rules/dateUtils';
import type { DocGia, ThamSo } from '../../../types/library';

export function CardRenewalsPage() {
  const [queue, setQueue] = React.useState<CardQueueItem[]>([]);
  const [readers, setReaders] = React.useState<DocGia[]>([]);
  const [policy, setPolicy] = React.useState<ThamSo | null>(null);
  const [selectedReader, setSelectedReader] = React.useState('');
  const [renewTarget, setRenewTarget] = React.useState<DocGia | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [items, rows, rules] = await Promise.all([
        operationalService.cardQueue(), readerService.list(), readerService.getParams(),
      ]);
      setQueue(items.filter(item => item.cardAction === 'RENEW'));
      setReaders(rows);
      setPolicy(rules);
      setSelectedReader(current => current || rows[0]?.MaDocGia || '');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không tải được yêu cầu gia hạn.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  async function decide(item: CardQueueItem, approveCard: boolean) {
    setBusy(true);
    try {
      await operationalService.decideCard(item.queueId, approveCard, approveCard ? undefined : 'Yêu cầu gia hạn không được chấp thuận.');
      toast.success(approveCard ? 'Đã duyệt gia hạn thẻ theo thời hạn trong quy định.' : 'Đã từ chối yêu cầu gia hạn.');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không xử lý được yêu cầu gia hạn.');
    } finally {
      setBusy(false);
    }
  }

  async function renewManually() {
    if (!renewTarget) return;
    setBusy(true);
    try {
      const result = await operationalService.renewCard(renewTarget.MaDocGia);
      toast.success(`Đã gia hạn ${renewTarget.MaDocGia} đến ${formatDateVn(result.expiresAt || '')} theo quy định.`);
      setRenewTarget(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể gia hạn thẻ.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-6">
    <WorkspacePageHeader eyebrow="Độc giả" title="Yêu cầu gia hạn thẻ" description="Theo dõi yêu cầu độc giả gửi và gia hạn thủ công theo thời hạn đang áp dụng trong quy định thư viện."
      actions={<Button variant="outline" size="sm" className="gap-1.5" onClick={() => void load()} disabled={loading}><RefreshCw className="h-4 w-4" /> Làm mới</Button>} />
    <Card>
      <CardHeader title={`Yêu cầu đang chờ (${queue.length})`} description="Độc giả chỉ gửi được yêu cầu sau khi thẻ hết hạn. Thủ thư và quản trị viên đều có thể duyệt hoặc từ chối." />
      <CardBody className="p-0">
        {loading ? <p className="p-8 text-center text-sm text-slate-500">Đang tải...</p> : queue.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">Hiện không có yêu cầu gia hạn nào.</p> :
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs text-slate-500"><tr><th className="px-4 py-3">Độc giả</th><th className="px-4 py-3">Thẻ</th><th className="px-4 py-3">Hết hạn hiện tại</th><th className="px-4 py-3">Gửi yêu cầu</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{queue.map(item => <tr key={item.queueId}>
              <td className="px-4 py-3"><div className="font-medium">{item.applicantName}</div><div className="text-xs text-slate-500">{item.readerCode}</div></td>
              <td className="px-4 py-3">{item.physicalCard}</td><td className="px-4 py-3">{formatDateVn(item.currentExpiry)}</td><td className="px-4 py-3">{item.sentTime}</td>
              <td className="px-4 py-3"><div className="flex justify-end gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(item, false)} className="gap-1"><X className="h-4 w-4" /> Từ chối</Button><Button size="sm" disabled={busy} onClick={() => void decide(item, true)} className="gap-1"><Check className="h-4 w-4" /> Duyệt</Button></div></td>
            </tr>)}</tbody>
          </table></div>}
      </CardBody>
    </Card>
    <Card>
      <CardHeader title="Gia hạn thủ công" description={policy ? `Mỗi lần gia hạn cộng ${policy.ThoiHanThe} tháng theo quy định hiện hành. Có thể gia hạn bất cứ lúc nào; thẻ còn hiệu lực sẽ được cộng tiếp từ ngày hết hạn.` : 'Áp dụng thời hạn gia hạn trong quy định thư viện.'} />
      <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex-1 text-sm font-medium">Chọn độc giả
          <SelectInput className="mt-1" value={selectedReader} onChange={event => setSelectedReader(event.target.value)}>
            {readers.map(reader => <option key={reader.MaDocGia} value={reader.MaDocGia}>{reader.HoTen} — {reader.MaDocGia} · HSD {formatDateVn(reader.NgayHetHan)}</option>)}
          </SelectInput>
        </label>
        <Button className="gap-1.5" disabled={loading || busy || !selectedReader} onClick={() => setRenewTarget(readers.find(reader => reader.MaDocGia === selectedReader) || null)}><CalendarClock className="h-4 w-4" /> Gia hạn thủ công</Button>
      </CardBody>
    </Card>
    <ConfirmDialog open={!!renewTarget} onOpenChange={open => { if (!open && !busy) setRenewTarget(null); }} loading={busy}
      title="Xác nhận gia hạn thẻ?" description={renewTarget ? `Thẻ của ${renewTarget.HoTen} (${renewTarget.MaDocGia}) sẽ được gia hạn theo quy định hiện hành${policy ? ` thêm ${policy.ThoiHanThe} tháng` : ''}.` : ''}
      confirmLabel="Gia hạn thẻ" onConfirm={renewManually} />
  </div>;
}
