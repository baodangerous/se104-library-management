import { registrationPasswordError } from "@se104/library-shared/lib/registrationPassword";
import * as React from "react";
import { toast } from "sonner";
import { adminService } from "../../../services/adminService";
import { readerService } from "../../../services/readerService";
import type { DocGia, TaiKhoan, UserRole } from "../../../types/library";

export interface AccountFormState {
  TenDangNhap: string;
  MatKhau: string;
  HoTen: string;
  Email: string;
  VaiTro: UserRole;
  MaDocGia: string;
  TrangThai: "ACTIVE" | "LOCKED";
}

const EMPTY_FORM: AccountFormState = {
  TenDangNhap: "",
  MatKhau: "",
  HoTen: "",
  Email: "",
  VaiTro: "LIBRARIAN",
  MaDocGia: "",
  TrangThai: "ACTIVE",
};

export function useAccounts() {
  const [accounts, setAccounts] = React.useState<TaiKhoan[]>([]);
  const [readers, setReaders] = React.useState<DocGia[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TaiKhoan | null>(null);
  const [deleting, setDeleting] = React.useState<TaiKhoan | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState<AccountFormState>(EMPTY_FORM);

  const loadData = React.useCallback(async () => {
    try {
      setLoading(true);
      const [a, r] = await Promise.all([
        adminService.listAccounts(),
        readerService.list(),
      ]);
      setAccounts(a);
      setReaders(r);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi tải danh sách tài khoản",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  async function resendActivation(acc: TaiKhoan) {
    setSaving(true);
    try {
      const { emailSent } = await adminService.resendActivation(acc.MaTaiKhoan);
      if (emailSent)
        toast.success(
          "Đã gửi liên kết kích hoạt mới. Liên kết cũ đã hết hiệu lực.",
        );
      else
        toast.error(
          "Chưa gửi được thư mời. Hãy kiểm tra cấu hình gửi email rồi gửi lại.",
        );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể gửi lại thư mời.",
      );
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  function openEdit(acc: TaiKhoan) {
    if (acc.TrangThai !== "ACTIVE" && acc.TrangThai !== "LOCKED") return;
    setEditing(acc);
    setForm({
      TenDangNhap: acc.TenDangNhap,
      MatKhau: "",
      HoTen: acc.HoTen,
      Email: acc.Email || "",
      VaiTro: acc.VaiTro,
      MaDocGia: acc.MaDocGia || "",
      TrangThai: acc.TrangThai,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      setSaving(true);
      if (editing) {
        const error = form.MatKhau && registrationPasswordError(form.MatKhau);
        if (error) throw new Error(error);
        await adminService.updateAccount(editing.MaTaiKhoan, {
          HoTen: form.HoTen,
          Email: form.Email.trim() || null,
          VaiTro: form.VaiTro,
          TrangThai: form.TrangThai,
          MaDocGia: form.VaiTro === "READER" ? form.MaDocGia || null : null,
          MatKhauMoi: form.MatKhau || undefined,
        });
        toast.success(`Đã cập nhật tài khoản ${editing.TenDangNhap}.`);
      } else {
        const result = await adminService.createAccount({
          TenDangNhap: form.TenDangNhap.trim(),
          HoTen: form.HoTen.trim(),
          Email: form.Email.trim(),
          VaiTro: form.VaiTro,
          MaDocGia: form.VaiTro === "READER" ? form.MaDocGia || null : null,
        });
        if (result.emailSent)
          toast.success(
            `Đã tạo tài khoản ${form.TenDangNhap.trim()} và gửi email xác nhận. Mật khẩu ban đầu: 123456789.`,
          );
        else
          toast.warning(
            `Đã tạo tài khoản ${form.TenDangNhap.trim()}, nhưng chưa gửi được email xác nhận. Hãy gửi lại thư mời.`,
          );
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể lưu tài khoản",
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await adminService.deleteAccount(deleting.MaTaiKhoan);
      toast.success(`Đã xóa tài khoản ${deleting.TenDangNhap}.`);
      setDeleting(null);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể xóa tài khoản",
      );
      setDeleting(null);
    }
  }

  return {
    accounts,
    readers: readers.filter(
      (reader) =>
        !accounts.some(
          (account) =>
            account.MaDocGia === reader.MaDocGia &&
            account.MaTaiKhoan !== editing?.MaTaiKhoan,
        ),
    ),
    loading,
    modalOpen,
    setModalOpen,
    editing,
    deleting,
    setDeleting,
    saving,
    form,
    setForm,
    openCreate,
    openEdit,
    resendActivation,
    handleSubmit,
    confirmDelete,
  };
}
