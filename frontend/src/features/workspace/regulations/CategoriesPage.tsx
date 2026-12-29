import * as React from 'react';
import { toast } from 'sonner';
import { ModalDialog } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { WorkspacePageHeader } from '../../../components/ui/workspace-header';
import { adminService } from '../../../services/adminService';
import type { TheLoai } from '../../../types/library';
import { CategoriesCard } from './CategoriesCard';
import { CategoryModal } from './CategoryModal';

export function CategoriesPage() {
  const [categories, setCategories] = React.useState<TheLoai[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [canEdit, setCanEdit] = React.useState(false);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TheLoai | null>(null);
  const [code, setCode] = React.useState('');
  const [name, setName] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<TheLoai | null>(null);
  const [replacementId, setReplacementId] = React.useState('');
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      setLoading(true);
      setCategories(await adminService.listCategories());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tải thể loại sách.');
    } finally {
      setLoading(false);
    }
  }, []);

  const checkAccess = React.useCallback(async () => {
    const allowed = await adminService.canEditCategories().catch(() => false);
    setCanEdit(allowed);
    if (!allowed) {
      setModalOpen(false);
      setDeleting(null);
    }
  }, []);

  React.useEffect(() => {
    void load();
    void checkAccess();
    window.addEventListener('focus', checkAccess);
    return () => window.removeEventListener('focus', checkAccess);
  }, [load, checkAccess]);

  function openAdd() {
    setEditing(null);
    setCode('');
    setName('');
    setModalOpen(true);
  }

  function openEdit(category: TheLoai) {
    setEditing(category);
    setCode(category.MaTheLoai);
    setName(category.TenTheLoai);
    setModalOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    try {
      setSaving(true);
      if (editing) {
        await adminService.updateCategory(editing.MaTheLoai, {
          MaTheLoai: code.trim().toUpperCase(),
          TenTheLoai: name.trim(),
        });
        toast.success('Đã cập nhật thể loại.');
      } else {
        await adminService.createCategory({ MaTheLoai: code.trim().toUpperCase(), TenTheLoai: name.trim() });
        toast.success('Đã thêm thể loại.');
      }
      setModalOpen(false);
      await load();
    } catch (error) {
      void checkAccess();
      toast.error(error instanceof Error ? error.message : 'Không thể lưu thể loại.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    const bookCount = Number(deleting.SoLuongSach ?? 0);
    if (bookCount > 0 && !replacementId) {
      toast.error('Hãy chọn thể loại nhận các đầu sách trước khi xóa.');
      return;
    }
    try {
      setDeleteBusy(true);
      await adminService.deleteCategory(deleting.MaTheLoai, replacementId || undefined);
      toast.success(bookCount > 0
        ? `Đã chuyển ${bookCount} đầu sách và xóa thể loại “${deleting.TenTheLoai}”.`
        : `Đã xóa thể loại “${deleting.TenTheLoai}”.`);
      setDeleting(null);
      setReplacementId('');
      await load();
    } catch (error) {
      void checkAccess();
      toast.error(error instanceof Error ? error.message : 'Không thể xóa thể loại.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Học liệu & Độc giả"
        title="Quản lý thể loại sách"
        description={canEdit
          ? 'Thêm, đổi tên và theo dõi số lượng sách theo từng thể loại. Chỉ có thể xóa thể loại chưa có sách.'
          : 'Bạn đang xem danh mục ở chế độ chỉ đọc.'}
      />
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Đang tải danh mục thể loại…</div>
      ) : (
        <CategoriesCard categories={categories} canEdit={canEdit} onAdd={openAdd} onEdit={openEdit} onRequestDelete={setDeleting} />
      )}
      <CategoryModal
        open={modalOpen}
        editingCat={editing}
        catCode={code}
        catName={name}
        saving={saving}
        onOpenChange={setModalOpen}
        onChangeCode={setCode}
        onChangeName={setName}
        onSubmit={save}
      />
      <ModalDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !deleteBusy) {
            setDeleting(null);
            setReplacementId('');
          }
        }}
        title="Xác nhận xóa thể loại sách"
        description={deleting ? `Xóa thể loại “${deleting.TenTheLoai}” (${deleting.MaTheLoai}).` : ''}
        maxWidthClass="max-w-md"
      >
        {deleting && (
          <div className="space-y-4">
            {Number(deleting.SoLuongSach ?? 0) > 0 ? (
              <>
                <p className="text-sm leading-relaxed text-slate-600">
                  Thể loại này đang có <strong>{deleting.SoLuongSach} đầu sách</strong>. Chọn thể loại nhận sách; mã sách, bản sao và lịch sử mượn vẫn được giữ nguyên.
                </p>
                <label className="block space-y-1.5 text-sm font-medium text-slate-700" htmlFor="replacement-category">
                  Thể loại nhận sách
                  <select
                    id="replacement-category"
                    value={replacementId}
                    onChange={(event) => setReplacementId(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#0054A6] focus:ring-2 focus:ring-[#0054A6]/15"
                  >
                    <option value="">Chọn thể loại</option>
                    {categories.filter((category) => category.MaTheLoai !== deleting.MaTheLoai).map((category) => (
                      <option key={category.MaTheLoai} value={category.MaTheLoai}>{category.MaTheLoai} — {category.TenTheLoai}</option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <p className="text-sm text-slate-600">Thể loại hiện không có đầu sách.</p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={deleteBusy} onClick={() => setDeleting(null)}>Hủy</Button>
              <Button variant="danger" disabled={deleteBusy || (Number(deleting.SoLuongSach ?? 0) > 0 && !replacementId)} onClick={confirmDelete}>
                {deleteBusy ? 'Đang xóa…' : 'Chuyển sách và xóa'}
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
