import * as React from 'react';
import { ModalDialog } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { operationalService } from '../../../services/operationalService';
import type { ChiNhanh, KeSach, LichSuCauHinh } from '../../../types/library';
import { CategoriesCard } from './CategoriesCard';
import { CategoryModal } from './CategoryModal';
import { ParamsFormCard } from './ParamsFormCard';
import { useRegulations } from './useRegulations';

export function RegulationsPage() {
  const state = useRegulations();
  const [history, setHistory] = React.useState<LichSuCauHinh[]>([]);
  const [branches, setBranches] = React.useState<ChiNhanh[]>([]);
  const [shelves, setShelves] = React.useState<KeSach[]>([]);

  React.useEffect(() => {
    operationalService.getRegulationHistory().then(setHistory).catch(() => {});
    operationalService
      .getBranches()
      .then((d) => {
        setBranches(d.branches);
        setShelves(d.shelves);
      })
      .catch(() => {});
  }, [state.savingParams]);

  if (state.loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Đang tải tham số quy định...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Quản trị & Cấu hình"
        title="Thay đổi quy định thư viện"
        description="Điều chỉnh tham số hoạt động, theo dõi lịch sử hiệu lực (QĐ31) và quản lý thể loại, chi nhánh."
      />

      <div className="space-y-5">
        <ParamsFormCard
          params={state.params}
          saving={state.savingParams}
          onChangeField={state.updateParamField}
          onSubmit={state.saveParams}
        />
        <CategoriesCard
          categories={state.categories}
          canEdit={state.canEditCategories}
          onAdd={state.openAddCategory}
          onEdit={state.openEditCategory}
          onRequestDelete={(category) => {
            state.setReplacementCategoryId('');
            state.setDeletingCat(category);
          }}
        />
      </div>

      <div className="space-y-5">
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Lịch sử hiệu lực cấu hình (QĐ31)
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Tham số</th>
                <th className="px-4 py-2.5">Giá trị</th>
                <th className="px-4 py-2.5">Hiệu lực</th>
                <th className="px-4 py-2.5">Người đổi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.MaLichSuCauHinh}>
                  <td className="px-4 py-2 font-mono font-semibold">{h.MaCauHinh}</td>
                  <td className="px-4 py-2 font-bold text-[#0054A6]">{h.GiaTri}</td>
                  <td className="px-4 py-2 text-slate-600">
                    {h.NgayHieuLuc} → {h.NgayHetHieuLuc || 'Đang áp dụng'}
                  </td>
                  <td className="px-4 py-2 text-slate-500">{h.NguoiThayDoi || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Chi nhánh &amp; Kệ sách ({branches.length} CN · {shelves.length} kệ)</h3>
          <div className="space-y-2">
            {branches.map((b) => (
              <div key={b.MaCN} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <p className="font-semibold text-slate-900">{b.MaCN} — {b.TenCN}</p>
                <p className="text-slate-500 mt-0.5">{b.DiaChi} · {b.SDT}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <CategoryModal
        open={state.catModalOpen}
        editingCat={state.editingCat}
        catCode={state.catCode}
        catName={state.catName}
        saving={state.savingCat}
        onOpenChange={state.setCatModalOpen}
        onChangeCode={state.setCatCode}
        onChangeName={state.setCatName}
        onSubmit={state.saveCategory}
      />

      <ModalDialog
        open={Boolean(state.deletingCat)}
        onOpenChange={(open) => {
          if (!open && !state.deletingCategory) {
            state.setDeletingCat(null);
            state.setReplacementCategoryId('');
          }
        }}
        title="Xác nhận xóa thể loại sách"
        description={state.deletingCat ? `Xóa thể loại "${state.deletingCat.TenTheLoai}" (${state.deletingCat.MaTheLoai}).` : ''}
        maxWidthClass="max-w-md"
      >
        {state.deletingCat && (
          <div className="space-y-4">
            {Number(state.deletingCat.SoLuongSach ?? 0) > 0 ? (
              <>
                <p className="text-sm leading-relaxed text-slate-600">
                  Thể loại này đang có <strong>{state.deletingCat.SoLuongSach} đầu sách</strong>. Chọn thể loại nhận sách; mã sách, bản sao và lịch sử mượn vẫn được giữ nguyên.
                </p>
                <label className="block space-y-1.5 text-sm font-medium text-slate-700" htmlFor="regulation-replacement-category">
                  Thể loại nhận sách
                  <select
                    id="regulation-replacement-category"
                    value={state.replacementCategoryId}
                    onChange={(event) => state.setReplacementCategoryId(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#0054A6] focus:ring-2 focus:ring-[#0054A6]/15"
                  >
                    <option value="">Chọn thể loại</option>
                    {state.categories.filter((category) => category.MaTheLoai !== state.deletingCat?.MaTheLoai).map((category) => (
                      <option key={category.MaTheLoai} value={category.MaTheLoai}>{category.MaTheLoai} — {category.TenTheLoai}</option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <p className="text-sm text-slate-600">Thể loại hiện không có đầu sách.</p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={state.deletingCategory} onClick={() => state.setDeletingCat(null)}>Hủy</Button>
              <Button variant="danger" disabled={state.deletingCategory || (Number(state.deletingCat.SoLuongSach ?? 0) > 0 && !state.replacementCategoryId)} onClick={state.confirmDeleteCategory}>
                {state.deletingCategory ? 'Đang xóa…' : 'Chuyển sách và xóa'}
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

