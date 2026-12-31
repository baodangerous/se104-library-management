import * as React from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Card, CardBody, CardHeader } from "../../../components/ui/card";
import { ConfirmDialog, ModalDialog } from "../../../components/ui/dialog";
import { FieldLabel, TextInput } from "../../../components/ui/input";
import { operationalService } from "../../../services/operationalService";
import type { QuyenItem, VaiTroItem, VaiTroQuyen } from "../../../types/library";

type PermissionForm = Pick<QuyenItem, "MaQuyen" | "TenQuyen" | "NhomChucNang">;
const EMPTY_FORM: PermissionForm = {
  MaQuyen: "",
  TenQuyen: "",
  NhomChucNang: "",
};

export function PermissionsCatalogPanel() {
  const [permissions, setPermissions] = React.useState<QuyenItem[]>([]);
  const [rolePermissions, setRolePermissions] = React.useState<VaiTroQuyen[]>(
    [],
  );
  const [roles, setRoles] = React.useState<VaiTroItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<QuyenItem | null>(null);
  const [form, setForm] = React.useState<PermissionForm>(EMPTY_FORM);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<QuyenItem | null>(null);
  const [busyDelete, setBusyDelete] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const matrix = await operationalService.getPermissionMatrix();
      setPermissions(matrix.permissions);
      setRolePermissions(matrix.rolePermissions);
      setRoles(Array.isArray(matrix.roles) ? matrix.roles : []);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Không tải được danh mục quyền.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  function startCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setOpen(true);
  }

  function startEdit(permission: QuyenItem) {
    setEditing(permission);
    setForm({ ...permission });
    setOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await operationalService.updatePermission(editing.MaQuyen, {
          TenQuyen: form.TenQuyen.trim(),
          NhomChucNang: form.NhomChucNang.trim(),
        });
        toast.success("Đã cập nhật thông tin quyền.");
      } else {
        await operationalService.createPermission({
          MaQuyen: form.MaQuyen.trim().toUpperCase(),
          TenQuyen: form.TenQuyen.trim(),
          NhomChucNang: form.NhomChucNang.trim(),
        });
        toast.success("Đã thêm quyền mới.");
      }
      setOpen(false);
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Không lưu được thông tin quyền.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusyDelete(true);
    try {
      await operationalService.deletePermission(deleting.MaQuyen);
      toast.success("Đã xóa quyền và các phân quyền vai trò liên quan.");
      setDeleting(null);
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Không xóa được quyền.",
      );
    } finally {
      setBusyDelete(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader
          title={`Danh mục quyền (${permissions.length})`}
          action={
            <Button size="sm" onClick={startCreate} className="gap-1.5">
              <Plus className="h-4 w-4" /> Thêm quyền
            </Button>
          }
        />
        <CardBody className="space-y-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Đang tải danh mục quyền...
            </p>
          ) : permissions.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Chưa có quyền nào.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã quyền</th>
                    <th className="px-4 py-3">Tên quyền</th>
                    <th className="px-4 py-3">Nhóm chức năng</th>
                    <th className="px-4 py-3">Đã cấp cho</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {permissions.map((permission) => {
                    const assignedRoleNames = rolePermissions
                      .filter((item) => item.MaQuyen === permission.MaQuyen)
                      .map((item) => item.MaVaiTro === "READER" ? "Độc giả" : roles.find((role) => role.MaVaiTro === item.MaVaiTro)?.TenVaiTro ?? item.MaVaiTro);
                    const isSystem = !permission.MaQuyen.startsWith("CUSTOM_");
                    return (
                      <tr
                        key={permission.MaQuyen}
                        className="hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0054A6]">
                          {permission.MaQuyen}
                          {isSystem && (
                            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-500">
                              Hệ thống
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {permission.TenQuyen}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {permission.NhomChucNang}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {assignedRoleNames.length ? assignedRoleNames.join(", ") : "Chưa cấp vai trò"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Sửa quyền ${permission.MaQuyen}`}
                              onClick={() => startEdit(permission)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            {!isSystem && (
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Xóa quyền ${permission.MaQuyen}`}
                                onClick={() => setDeleting(permission)}
                              >
                                <Trash2 className="h-4 w-4 text-rose-600" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <ModalDialog
        open={open}
        onOpenChange={(next) => !saving && setOpen(next)}
        title={editing ? "Chỉnh sửa thông tin quyền" : "Thêm quyền mới"}
      >
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <FieldLabel htmlFor="permission-code" required>
              Mã quyền
            </FieldLabel>
            <TextInput
              id="permission-code"
              required
              maxLength={63}
              pattern="CUSTOM_[A-Z0-9_]+"
              placeholder="CUSTOM_BOOK_REVIEW"
              value={form.MaQuyen}
              disabled={Boolean(editing) || saving}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  MaQuyen: event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9_]/g, ""),
                }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel htmlFor="permission-name" required>
              Tên quyền
            </FieldLabel>
            <TextInput
              id="permission-name"
              required
              minLength={2}
              maxLength={120}
              value={form.TenQuyen}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  TenQuyen: event.target.value,
                }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel htmlFor="permission-group" required>
              Nhóm chức năng
            </FieldLabel>
            <TextInput
              id="permission-group"
              required
              minLength={2}
              maxLength={80}
              value={form.NhomChucNang}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  NhomChucNang: event.target.value,
                }))
              }
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={saving}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Thêm quyền"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(next) => !next && !busyDelete && setDeleting(null)}
        title="Xóa quyền mở rộng?"
        description={`Quyền ${deleting?.MaQuyen} sẽ bị xóa khỏi danh mục và thu hồi khỏi các vai trò đã được cấp.`}
        onConfirm={remove}
        loading={busyDelete}
      />
    </>
  );
}
