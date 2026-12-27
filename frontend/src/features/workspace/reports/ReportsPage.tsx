import * as React from 'react';
import { ModalDialog } from '../../../components/ui/dialog';
import type { BaoCaoDaLap, BaoCaoBM71Response, BaoCaoBM72Response } from '../../../types/library';
import * as Tabs from '@radix-ui/react-tabs';
import { Printer, Save } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { ReportBM71Panel } from './ReportBM71Panel';
import { ReportBM72Panel } from './ReportBM72Panel';
import { useReports } from './useReports';

export function ReportsPage() {
  const state = useReports();
  const [snapshot, setSnapshot] = React.useState<BaoCaoDaLap | null>(null);
  const [activeTab, setActiveTab] = React.useState<'bm71' | 'bm72'>('bm71');

  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Thống kê & Kết xuất"
        title="Lập báo cáo"
        description="Thống kê động tình hình mượn sách theo thể loại và danh sách sách trả trễ, hỗ trợ lưu lịch sử báo cáo, in ấn và xuất CSV."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={state.savingReport || (activeTab === 'bm71' ? state.loading71 || !state.bm71 : state.loading72 || !state.bm72)}
              onClick={() => state.saveCurrentReport(activeTab === 'bm71' ? 'BM7.1' : 'BM7.2')}
            >
              <Save className="w-4 h-4" />
              {state.savingReport ? 'Đang lưu...' : `Lưu ${activeTab === 'bm71' ? 'BM7.1' : 'BM7.2'}`}
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" /> In báo cáo
            </Button>
          </div>
        }
      />

      <Tabs.Root value={activeTab} onValueChange={(v) => setActiveTab(v as 'bm71' | 'bm72')} className="space-y-4">
        <Tabs.List className="inline-flex rounded-xl bg-slate-200/70 p-1 gap-1">
          <Tabs.Trigger
            value="bm71"
            className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-600 data-[state=active]:bg-white data-[state=active]:text-[#0054A6] data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            Thống kê mượn theo thể loại
          </Tabs.Trigger>
          <Tabs.Trigger
            value="bm72"
            className="px-4 py-2 text-xs font-semibold rounded-lg text-slate-600 data-[state=active]:bg-white data-[state=active]:text-[#0054A6] data-[state=active]:shadow-xs transition-all cursor-pointer"
          >
            Danh sách sách trả trễ
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="bm71">
          <ReportBM71Panel
            thang={state.thang}
            nam={state.nam}
            bm71={state.bm71}
            loading={state.loading71}
            onChangeThang={state.setThang}
            onChangeNam={state.setNam}
            onExportCsv={state.exportBM71}
          />
        </Tabs.Content>

        <Tabs.Content value="bm72">
          <ReportBM72Panel
            ngay={state.ngayBM72}
            bm72={state.bm72}
            loading={state.loading72}
            onChangeNgay={state.setNgayBM72}
            onExportCsv={state.exportBM72}
          />
        </Tabs.Content>
      </Tabs.Root>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Lịch sử báo cáo đã lập ({state.savedReports.length})
          </h3>
        </div>
        {state.savedReports.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Chưa có báo cáo nào được lưu. Nhấn “Lưu BM7.1” hoặc “Lưu BM7.2” ở góc trên để lưu trữ báo cáo kỳ hiện tại.
          </div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Mã</th>
                <th className="px-4 py-2.5">Loại báo cáo</th>
                <th className="px-4 py-2.5">Kỳ báo cáo</th>
                <th className="px-4 py-2.5">Người lập</th>
                <th className="px-4 py-2.5">Thời điểm lập</th>
                <th className="px-4 py-2.5">Nội dung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.savedReports.map((r) => (
                <tr key={r.MaBaoCao}>
                  <td className="px-4 py-2 font-mono font-semibold text-[#0054A6]">#{r.MaBaoCao}</td>
                  <td className="px-4 py-2 font-semibold text-slate-900">{r.LoaiBaoCao}</td>
                  <td className="px-4 py-2 font-mono text-slate-700">{r.KyBaoCao}</td>
                  <td className="px-4 py-2 text-slate-700">{r.NguoiLap}</td>
                  <td className="px-4 py-2 text-slate-500 tabular-nums">
                    {new Date(r.ThoiDiemLap).toLocaleString('vi-VN')}
                  </td>
                  <td className="px-4 py-2"><Button variant="outline" size="sm" onClick={() => setSnapshot(r)}>Xem bản lưu</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {snapshot && (
        <ModalDialog open onOpenChange={() => setSnapshot(null)} title={snapshot.LoaiBaoCao + ' · ' + snapshot.KyBaoCao}
          description={'Lập bởi ' + snapshot.NguoiLap + ' · ' + new Date(snapshot.ThoiDiemLap).toLocaleString('vi-VN')}>
          <SavedContent report={snapshot} />
        </ModalDialog>
      )}
    </div>
  );
}

function SavedContent({ report }: { report: BaoCaoDaLap }) {
  try {
    const data = JSON.parse(report.DuLieuJson);
    const lines = report.LoaiBaoCao === 'BM7.1'
      ? (data as BaoCaoBM71Response).rows.map(r => r.TenTheLoai + ' · ' + r.SoLuotMuon + ' lượt mượn (' + r.TiLe + '%)')
      : (data as BaoCaoBM72Response).rows.map(r => r.TenSach + ' · ' + r.MaDocGia + ' · ' + r.SoNgayTraTre + ' ngày trễ · ' + r.TienPhatDuKien.toLocaleString('vi-VN') + ' ₫ · ' + r.TrangThai);
    return lines.length ? <ul className="divide-y text-sm">{lines.map((line, i) => <li key={i} className="py-3">{line}</li>)}</ul> : <p>Kỳ này không có dữ liệu.</p>;
  } catch {
    return <p>Không đọc được nội dung bản lưu này.</p>;
  }
}

