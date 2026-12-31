import { PasswordRequirements } from "../../../components/ui/PasswordRequirements";
import * as React from "react";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input, Label, Select } from "../../../components/ui/input";
import type { DocGia, TaiKhoan, UserRole, VaiTroItem } from "../../../types/library";
import type { AccountFormState } from "./useAccounts";

interface AccountFormModalProps {
  open: boolean;
  editing: TaiKhoan | null;
  form: AccountFormState;
  readers: DocGia[];
  roles: VaiTroItem[];
  currentRole: UserRole;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onChangeForm: React.Dispatch<React.SetStateAction<AccountFormState>>;
  onSubmit: (e: React.FormEvent) => void;
}

export function AccountFormModal({
  open,
  editing,
  form,
  readers,
  roles,
  currentRole,
  saving,
  onOpenChange,
  onChangeForm,
  onSubmit,
}: AccountFormModalProps) {
  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        editing
          ? `Cập nhật tài khoản: ${editing.TenDangNhap}`
          : "Tạo tài khoản mới"
      }
      maxWidthClass="max-w-md"
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {!editing ? (
          <div className="space-y-1.5">
            <Label htmlFor="acc-user">Tên đăng nhập</Label>
            <Input
              id="acc-user"
              value={form.TenDangNhap}
              onChange={(e) =>
                onChangeForm((p) => ({ ...p, TenDangNhap: e.target.value }))
              }
              required
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="acc-name">Họ và tên</Label>
          <Input
            id="acc-name"
            value={form.HoTen}
            onChange={(e) =>
              onChangeForm((p) => ({ ...p, HoTen: e.target.value }))
            }
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="acc-email">
            Email đăng nhập{editing ? " (không bắt buộc)" : " *"}
          </Label>
          <Input
            id="acc-email"
            type="email"
            autoComplete="email"
            placeholder="ten@gmail.com"
            required={!editing}
            value={form.Email}
            onChange={(e) =>
              onChangeForm((p) => ({ ...p, Email: e.target.value }))
            }
          />
          <p className="text-xs text-slate-500">
            {editing
              ? "Email dùng để đăng nhập vào thư viện."
              : "Người nhận sẽ nhận mật khẩu ban đầu 123456789 và liên kết email để xác nhận, kích hoạt tài khoản."}
          </p>
        </div>

        {editing && (
          <div className="space-y-1.5">
            <Label htmlFor="acc-pass">
              Mật khẩu mới (để trống nếu giữ nguyên)
            </Label>
            <Input
              id="acc-pass"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={form.MatKhau}
              onChange={(e) =>
                onChangeForm((p) => ({ ...p, MatKhau: e.target.value }))
              }
            />
            {form.MatKhau && <PasswordRequirements password={form.MatKhau} />}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="acc-role">Vai trò</Label>
            <Select
              id="acc-role"
              value={form.VaiTro}
              onChange={(e) =>
                onChangeForm((p) => ({
                  ...p,
                  VaiTro: e.target.value as UserRole,
                }))
              }
            >
              {roles.filter((role) => currentRole === "ADMIN" || role.MaVaiTro !== "ADMIN").map((role) => (
                <option key={role.MaVaiTro} value={role.MaVaiTro}>{role.MaVaiTro} ({role.MaVaiTro === "READER" ? "Độc giả" : role.TenVaiTro})</option>
              ))}
            </Select>
          </div>
          {editing ? (
            <div className="space-y-1.5">
              <Label htmlFor="acc-status">Trạng thái</Label>
              <Select
                id="acc-status"
                value={form.TrangThai}
                onChange={(e) =>
                  onChangeForm((p) => ({
                    ...p,
                    TrangThai: e.target.value as "ACTIVE" | "LOCKED",
                  }))
                }
              >
                <option value="ACTIVE">Hoạt động</option>
                <option value="LOCKED">Tạm khóa</option>
              </Select>
            </div>
          ) : null}
        </div>

        {form.VaiTro === "READER" ? (
          <div className="space-y-1.5">
            <Label htmlFor="acc-reader">Liên kết thẻ độc giả</Label>
            <Select
              id="acc-reader"
              value={form.MaDocGia}
              onChange={(e) =>
                onChangeForm((p) => ({ ...p, MaDocGia: e.target.value }))
              }
            >
              <option value="">-- Không liên kết --</option>
              {readers.map((r) => (
                <option key={r.MaDocGia} value={r.MaDocGia}>
                  {r.MaDocGia} — {r.HoTen}
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Hủy bỏ
          </Button>
          <Button type="submit" disabled={saving}>
            {saving
              ? "Đang lưu..."
              : editing
                ? "Lưu tài khoản"
                : "Tạo và gửi lời mời"}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
