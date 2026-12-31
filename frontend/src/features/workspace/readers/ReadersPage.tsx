import * as React from 'react';
import { ClipboardCheck, History, Plus, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { ModalDialog } from '../../../components/ui/dialog';
import { SurfaceCard, SurfaceCardHeader } from '../../../components/ui/card';
import { DataTable } from '../../../components/ui/data-table';
import { ConfirmDialog } from '../../../components/ui/dialog';
import type { DocGia } from '../../../types/library';
import { buildReaderColumns } from './readerColumns';
import { ReaderFormModal } from './ReaderFormModal';
import { ReaderRegistrationsPage } from './ReaderRegistrationsPage';
import { useReaders } from './useReaders';
import { operationalService, type CardRenewalHistoryItem } from '../../../services/operationalService';
import { formatDateVn } from '../../../services/rules/dateUtils';

export function ReadersPage({ onPendingCountChange, isAdmin = false }: { onPendingCountChange: (count: number) => void; isAdmin?: boolean }) {
  const {
    readers,
    loaiList,
    thamSo,
    loading,
    search,
    setSearch,
    loaiFilter,
    setLoaiFilter,
    saveReader,
    deleteReader,
    renewReaderCard,
  } = useReaders();

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<DocGia | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<DocGia | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [activeSection, setActiveSection] = React.useState<'directory' | 'pending'>('directory');
  const [historyTarget, setHistoryTarget] = React.useState<DocGia | null>(null);
  const [renewalHistory, setRenewalHistory] = React.useState<CardRenewalHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [pendingCount, setPendingCount] = React.useState(0);
  const handlePendingCountChange = React.useCallback((count: number) => {
    setPendingCount(count);
    onPendingCountChange(count);
  }, [onPendingCountChange]);

  const columns = React.useMemo(
    () =>
      buildReaderColumns(
        (reader) => {
          setEditing(reader);
          setModalOpen(true);
        },
        (reader) => setDeleteTarget(reader),
        (reader) => {
          renewReaderCard(reader).catch((err: any) =>
            toast.error(err?.message || 'Không thể gia hạn thẻ.')
          );
        },
        async (reader) => {
          setHistoryTarget(reader);
          setHistoryLoading(true);
          try {
            setRenewalHistory(await operationalService.listCardRenewalHistory(reader.MaDocGia));
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Không tải được lịch sử gia hạn thẻ.');
            setHistoryTarget(null);
          } finally {
            setHistoryLoading(false);
          }
        },
      ),
    [renewReaderCard]
  );

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteReader(deleteTarget);
      setDeleteTarget(null);
    } catch (err: any) {
      toast.error(err?.message || 'Không thể xóa độc giả.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Quản lý độc giả
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {thamSo
              ? `Quản lý hồ sơ và lập thẻ độc giả · Độ tuổi ${thamSo.TuoiToiThieu}–${thamSo.TuoiToiDa} · Thời hạn ${thamSo.ThoiHanThe} tháng.`
              : 'Quản lý hồ sơ và lập thẻ độc giả.'}
          </p>
        </div>
        {activeSection === 'directory' && <Button
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
        >
          <Plus className="w-4 h-4" />
          Lập thẻ độc giả
        </Button>}
      </div>

      <div className="border-b border-slate-200">
        <div role="tablist" aria-label="Khu vực quản lý độc giả" className="flex gap-2 overflow-x-auto">
          <button
            type="button"
            role="tab"
            id="readers-tab-directory"
            aria-selected={activeSection === 'directory'}
            aria-controls="readers-panel-directory"
            onClick={() => setActiveSection('directory')}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors ${activeSection === 'directory' ? 'border-[#0054A6] text-[#0054A6]' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            <Users className="h-4 w-4" /> Danh sách độc giả
          </button>
          <button
            type="button"
            role="tab"
            id="readers-tab-pending"
            aria-selected={activeSection === 'pending'}
            aria-controls="readers-panel-pending"
            onClick={() => setActiveSection('pending')}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors ${activeSection === 'pending' ? 'border-[#0054A6] text-[#0054A6]' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            <ClipboardCheck className="h-4 w-4" /> Chờ duyệt
            {pendingCount > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{pendingCount}</span>}
          </button>
        </div>
      </div>

      <section role="tabpanel" id="readers-panel-directory" aria-labelledby="readers-tab-directory" hidden={activeSection !== 'directory'} className="space-y-6">
      <SurfaceCard>
        <SurfaceCardHeader
          title={`Danh sách độc giả (${readers.length})`}
          description="Tìm kiếm theo mã độc giả, họ tên, email hoặc lọc theo loại độc giả"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Tìm kiếm độc giả"
                  placeholder="Tìm mã, họ tên, email..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg w-56 focus:outline-none focus:border-[#0054A6]"
                />
              </div>
              <select
                aria-label="Lọc theo loại độc giả"
                value={loaiFilter}
                onChange={(e) => setLoaiFilter(e.target.value)}
                className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0054A6]"
              >
                <option value="ALL">Tất cả loại độc giả</option>
                {loaiList.map((l) => (
                  <option key={l.MaLoaiDocGia} value={l.MaLoaiDocGia}>
                    {l.TenLoaiDocGia}
                  </option>
                ))}
              </select>
            </div>
          }
        />

        <DataTable
          columns={columns}
          data={readers}
          loading={loading}
          emptyTitle="Không tìm thấy độc giả"
          emptyDescription="Thử thay đổi từ khóa tìm kiếm hoặc nhấn Lập thẻ độc giả để thêm mới."
        />
      </SurfaceCard>
      </section>

      <section role="tabpanel" id="readers-panel-pending" aria-labelledby="readers-tab-pending" hidden={activeSection !== 'pending'}>
        <ReaderRegistrationsPage onCountChange={handlePendingCountChange} embedded isAdmin={isAdmin} />
      </section>

      <ReaderFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        editing={editing}
        loaiList={loaiList}
        thamSo={thamSo}
        onSave={saveReader}
      />

      <ModalDialog
        open={Boolean(historyTarget)}
        onOpenChange={(open) => { if (!open) setHistoryTarget(null); }}
        title={`Lịch sử gia hạn thẻ${historyTarget ? ` · ${historyTarget.MaDocGia}` : ''}`}
        description={historyTarget?.HoTen || ''}
      >
        {historyLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">Đang tải lịch sử...</p>
        ) : renewalHistory.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            Chưa có lần gia hạn nào được ghi nhận.
          </div>
        ) : (
          <ol className="max-h-[55vh] space-y-3 overflow-y-auto">
            {renewalHistory.map((item) => (
              <li key={item.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-700">{item.cardId}</span>
                  <span className="text-xs text-slate-500">{new Date(item.occurredAt).toLocaleString('vi-VN')}</span>
                </div>
                <p className="mt-2 text-sm text-slate-700">
                  Hạn cũ <span className="font-medium">{formatDateVn(item.previousExpiry)}</span>
                  <span className="mx-1.5 text-slate-400">→</span>
                  Hạn mới <span className="font-semibold text-emerald-700">{formatDateVn(item.newExpiry)}</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {item.source === 'DUYET_YEU_CAU' ? 'Duyệt yêu cầu gia hạn' : item.source === 'AP_DUNG_QUY_DINH' ? 'Áp dụng quy định mới' : 'Gia hạn thủ công'}
                  {item.performedBy ? ` · ${item.performedBy}` : ''}
                </p>
              </li>
            ))}
          </ol>
        )}
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Xác nhận xóa thẻ độc giả"
        description={`Bạn có chắc muốn xóa thẻ độc giả ${deleteTarget?.MaDocGia} – ${deleteTarget?.HoTen}? Thao tác này không thể hoàn tác.`}
        onConfirm={handleConfirmDelete}
        loading={deleting}
      />
    </div>
  );
}

