import * as React from 'react';
import { toast } from 'sonner';
import { adminService } from '../../../services/adminService';
import { validateRegulationParams } from '../../../services/rules/catalogRules';
import type { ThamSo, TheLoai } from '../../../types/library';

export function useRegulations() {
  const [params, setParams] = React.useState<ThamSo | null>(null);
  const [categories, setCategories] = React.useState<TheLoai[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [canEditCategories, setCanEditCategories] = React.useState(false);
  const [savingParams, setSavingParams] = React.useState(false);

  const [catModalOpen, setCatModalOpen] = React.useState(false);
  const [editingCat, setEditingCat] = React.useState<TheLoai | null>(null);
  const [catCode, setCatCode] = React.useState('');
  const [catName, setCatName] = React.useState('');
  const [savingCat, setSavingCat] = React.useState(false);
  const [deletingCat, setDeletingCat] = React.useState<TheLoai | null>(null);
  const [replacementCategoryId, setReplacementCategoryId] = React.useState('');
  const [deletingCategory, setDeletingCategory] = React.useState(false);

  const loadData = React.useCallback(async () => {
    try {
      setLoading(true);
      const [p, c, allowed] = await Promise.all([
        adminService.getParams(),
        adminService.listCategories(),
        adminService.canEditCategories().catch(() => false),
      ]);
      setCanEditCategories(allowed);
      setParams(p);
      setCategories(c);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tải cấu hình quy định');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  async function saveParamField(key: keyof Omit<ThamSo, 'MaThamSo'>, value: number, applyToExistingCards = false): Promise<boolean> {
    if (!params) return false;
    const payload = {
      TuoiToiThieu: Number(key === 'TuoiToiThieu' ? value : params.TuoiToiThieu),
      TuoiToiDa: Number(key === 'TuoiToiDa' ? value : params.TuoiToiDa),
      ThoiHanThe: Number(key === 'ThoiHanThe' ? value : params.ThoiHanThe),
      KhoangCachNamXuatBan: Number(key === 'KhoangCachNamXuatBan' ? value : params.KhoangCachNamXuatBan),
      SoSachMuonToiDa: Number(key === 'SoSachMuonToiDa' ? value : params.SoSachMuonToiDa),
      SoNgayMuonToiDa: Number(key === 'SoNgayMuonToiDa' ? value : params.SoNgayMuonToiDa),
      TienPhatMoiNgay: Number(key === 'TienPhatMoiNgay' ? value : params.TienPhatMoiNgay ?? 1000),
    };
    const check = validateRegulationParams(payload);
    if (!check.valid) {
      toast.error(check.error || 'Tham số không hợp lệ');
      return false;
    }
    try {
      setSavingParams(true);
      const updated = await adminService.updateParams(payload, applyToExistingCards);
      setParams(updated);
      toast.success(key === 'ThoiHanThe' && applyToExistingCards
        ? 'Đã lưu thời hạn thẻ và áp dụng cho các thẻ đang dùng.'
        : 'Đã lưu tham số quy định.');
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu quy định');
      return false;
    } finally {
      setSavingParams(false);
    }
  }

  function openAddCategory() {
    setEditingCat(null);
    setCatCode('');
    setCatName('');
    setCatModalOpen(true);
  }

  function openEditCategory(cat: TheLoai) {
    setEditingCat(cat);
    setCatCode(cat.MaTheLoai);
    setCatName(cat.TenTheLoai);
    setCatModalOpen(true);
  }

  async function saveCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      setSavingCat(true);
      if (editingCat) {
        await adminService.updateCategory(editingCat.MaTheLoai, {
          MaTheLoai: catCode.trim().toUpperCase(),
          TenTheLoai: catName.trim(),
        });
        toast.success('Đã cập nhật mã và tên thể loại.');
      } else {
        await adminService.createCategory({
          MaTheLoai: catCode.trim().toUpperCase(),
          TenTheLoai: catName.trim(),
        });
        toast.success('Đã thêm thể loại sách mới.');
      }
      setCatModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu thể loại');
    } finally {
      setSavingCat(false);
    }
  }

  async function confirmDeleteCategory() {
    if (!deletingCat) return;
    const bookCount = Number(deletingCat.SoLuongSach ?? 0);
    if (bookCount > 0 && !replacementCategoryId) {
      toast.error('Hãy chọn thể loại nhận các đầu sách trước khi xóa.');
      return;
    }
    try {
      setDeletingCategory(true);
      await adminService.deleteCategory(deletingCat.MaTheLoai, replacementCategoryId || undefined);
      toast.success(bookCount > 0
        ? `Đã chuyển ${bookCount} đầu sách và xóa thể loại "${deletingCat.TenTheLoai}".`
        : `Đã xóa thể loại "${deletingCat.TenTheLoai}".`);
      setDeletingCat(null);
      setReplacementCategoryId('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xóa thể loại');
    } finally {
      setDeletingCategory(false);
    }
  }

  return {
    params,
    categories,
    canEditCategories,
    loading,
    savingParams,
    catModalOpen,
    setCatModalOpen,
    editingCat,
    catCode,
    setCatCode,
    catName,
    setCatName,
    savingCat,
    deletingCat,
    setDeletingCat,
    replacementCategoryId,
    setReplacementCategoryId,
    deletingCategory,
    saveParamField,
    openAddCategory,
    openEditCategory,
    saveCategory,
    confirmDeleteCategory,
  };
}

