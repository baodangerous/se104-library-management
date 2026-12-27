import * as React from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '../../../components/ui/dialog';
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
        await adminService.updateCategory(editing.MaTheLoai, name.trim());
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
    try {
      await adminService.deleteCategory(deleting.MaTheLoai);
      toast.success(`Đã xóa thể loại “${deleting.TenTheLoai}”.`);
      setDeleting(null);
      await load();
    } catch (error) {
      void checkAccess();
      toast.error(error instanceof Error ? error.message : 'Không thể xóa thể loại.');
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
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xác nhận xóa thể loại sách"
        description={deleting ? `Xóa thể loại “${deleting.TenTheLoai}” (${deleting.MaTheLoai})? Thao tác sẽ bị từ chối nếu đang có sách thuộc thể loại này.` : ''}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
