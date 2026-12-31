import * as React from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Card, CardBody, CardHeader } from "../../../components/ui/card";
import { ConfirmDialog, ModalDialog } from "../../../components/ui/dialog";
import { FieldLabel, TextInput } from "../../../components/ui/input";
import { operationalService } from "../../../services/operationalService";
import type { VaiTroItem } from "../../../types/library";

interface RoleGroupsPanelProps {
  onChanged: () => Promise<void>;
}

export function RoleGroupsPanel({ onChanged }: RoleGroupsPanelProps) {
  const [roles, setRoles] = React.useState<VaiTroItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<VaiTroItem | null>(null);
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<VaiTroItem | null>(null);

  const load = React.useCallback(async () => {
    try {
      const result = await operationalService.listRoles();
      if (!Array.isArray(result)) throw new Error("API chưa trả về danh sách vai trò.");
      setRoles(result);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Không tải được nhóm quyền.");
    } finally {
      setLoading(false);
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  function startCreate() {
    setEditing(null);
    setCode("CUSTOM_ROLE_");
    setName("");
    setOpen(true);
  }
  function startEdit(role: VaiTroItem) {
    setEditing(role);
    setCode(role.MaVaiTro);
    setName(role.TenVaiTro);
    setOpen(true);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      if (editing) await operationalService.updateRole(editing.MaVaiTro, { TenVaiTro: name.trim() });
      else await operationalService.createRole({ MaVaiTro: code.trim().toUpperCase(), TenVaiTro: name.trim() });
      toast.success(editing ? "Đã cập nhật nhóm quyền." : "Đã thêm nhóm quyền.");
      setOpen(false);
      await Promise.all([load(), onChanged()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không lưu được nhóm quyền.");
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setSaving(true);
    try {
      await operationalService.deleteRole(deleting.MaVaiTro);
      toast.success("Đã xóa nhóm quyền.");
      setDeleting(null);
      await Promise.all([load(), onChanged()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không xóa được nhóm quyền.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <Card>
      <CardHeader title="Nhóm phân quyền" description="Tạo vai trò mới; vai trò đang được gán cho tài khoản sẽ không thể xóa." action={<Button size="sm" onClick={startCreate} disabled={Boolean(loadError)} className="gap-1.5"><Plus className="h-4 w-4" /> Thêm vai trò</Button>} />
      <CardBody className="p-0">
        {loading ? <p className="p-5 text-sm text-slate-500">Đang tải nhóm quyền...</p> : loadError ? <div className="space-y-2 p-5 text-sm text-amber-800"><p>Không tải được danh sách vai trò từ BE: {loadError}</p><p>Hãy khởi động lại BE từ mã mới. Nếu endpoint vẫn 404, hãy kiểm tra BE đã nhận route phân quyền mới chưa.</p><Button variant="outline" size="sm" onClick={() => { setLoading(true); void load(); }}>Thử lại</Button></div> : <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-4 py-3">Mã vai trò</th><th className="px-4 py-3">Tên vai trò</th><th className="px-4 py-3">Loại</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{roles.map((role) => <tr key={role.MaVaiTro}>
              <td className="px-4 py-3 font-mono text-xs font-semibold">{role.MaVaiTro}</td><td className="px-4 py-3 font-medium">{role.MaVaiTro === "READER" ? "Độc giả" : role.TenVaiTro || role.MaVaiTro}</td><td className="px-4 py-3 text-xs text-slate-500">{role.HeThong ? "Hệ thống" : "Tùy chỉnh"}</td>
              <td className="px-4 py-3"><div className="flex justify-end gap-1">{!role.HeThong && <><Button variant="ghost" size="icon" aria-label={`Sửa ${role.TenVaiTro || role.MaVaiTro}`} onClick={() => startEdit(role)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" aria-label={`Xóa ${role.TenVaiTro || role.MaVaiTro}`} onClick={() => setDeleting(role)}><Trash2 className="h-4 w-4 text-rose-600" /></Button></>}</div></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </CardBody>
    </Card>
    <ModalDialog open={open} onOpenChange={(next) => !saving && setOpen(next)} title={editing ? `Sửa vai trò ${editing.MaVaiTro}` : "Thêm vai trò mới"}>
      <form onSubmit={save} className="space-y-4">
        <div className="space-y-1.5"><FieldLabel htmlFor="role-code" required>Mã vai trò</FieldLabel><TextInput id="role-code" required maxLength={60} pattern="CUSTOM_ROLE_[A-Z0-9_]+" placeholder="CUSTOM_ROLE_REVIEWER" value={code} disabled={Boolean(editing) || saving} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""))} /><p className="text-xs text-slate-500">Mã vai trò tùy chỉnh phải bắt đầu bằng CUSTOM_ROLE_.</p></div>
        <div className="space-y-1.5"><FieldLabel htmlFor="role-name" required>Tên hiển thị</FieldLabel><TextInput id="role-name" required minLength={2} maxLength={80} value={name} disabled={saving} onChange={(event) => setName(event.target.value)} /></div>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Hủy</Button><Button type="submit" disabled={saving}>{saving ? "Đang lưu..." : "Lưu vai trò"}</Button></div>
      </form>
    </ModalDialog>
    <ConfirmDialog open={Boolean(deleting)} onOpenChange={(next) => !next && !saving && setDeleting(null)} title="Xóa vai trò?" description={`Vai trò ${deleting?.TenVaiTro || deleting?.MaVaiTro} chỉ xóa được khi chưa gán cho tài khoản.`} onConfirm={remove} loading={saving} />
  </>;
}
