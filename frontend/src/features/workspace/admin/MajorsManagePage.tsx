import * as React from "react";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Card, CardBody } from "../../../components/ui/card";
import { ConfirmDialog, ModalDialog } from "../../../components/ui/dialog";
import { Input, Label } from "../../../components/ui/input";
import { WorkspacePageHeader } from "../../../components/ui/workspace-header";
import { apiRequest } from "../../../services/apiClient";
import type { NganhHoc } from "../../../types/portal";

type FormState = {
  MaNganh: string;
  TenNganh: string;
  Khoa: string;
  BacDaoTao: string;
  MoTaNgan: string;
};
const EMPTY: FormState = {
  MaNganh: "",
  TenNganh: "",
  Khoa: "",
  BacDaoTao: "",
  MoTaNgan: "",
};

export function MajorsManagePage() {
  const [items, setItems] = React.useState<NganhHoc[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<NganhHoc | null>(null);
  const [form, setForm] = React.useState<FormState>(EMPTY);
  const [deleting, setDeleting] = React.useState<NganhHoc | null>(null);
  const [saving, setSaving] = React.useState(false);
  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      setItems(await apiRequest<NganhHoc[]>("/majors"));
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Không tải được danh sách ngành học.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  React.useEffect(() => {
    void load();
  }, [load]);
  function startEdit(item?: NganhHoc) {
    setEditing(item ?? null);
    setForm(
      item
        ? {
            MaNganh: item.MaNganh,
            TenNganh: item.TenNganh,
            Khoa: item.Khoa,
            BacDaoTao: item.BacDaoTao ?? "",
            MoTaNgan: item.MoTaNgan ?? "",
          }
        : EMPTY,
    );
    setOpen(true);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, ChuongTrinh: editing?.ChuongTrinh ?? [] };
      if (editing)
        await apiRequest(`/majors/${encodeURIComponent(editing.MaNganh)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      else
        await apiRequest("/majors", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      toast.success(editing ? "Đã cập nhật ngành học." : "Đã thêm ngành học.");
      setOpen(false);
      await load();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không lưu được ngành học.",
      );
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    try {
      await apiRequest(`/majors/${encodeURIComponent(deleting.MaNganh)}`, {
        method: "DELETE",
      });
      toast.success("Đã xóa ngành học.");
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không xóa được ngành học.",
      );
    }
  }
  return (
    <div className="space-y-5">
      <WorkspacePageHeader
        title="Quản lý ngành học"
        description="Thêm, cập nhật và xóa danh mục ngành học dùng khi phân loại sách."
        actions={
          <>
            <Button variant="outline" onClick={() => void load()}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Tải lại
            </Button>
            <Button onClick={() => startEdit()}>
              <Plus className="mr-2 h-4 w-4" />
              Thêm ngành
            </Button>
          </>
        }
      />
      <Card>
        <CardBody className="p-0 overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-3">Mã ngành</th>
                <th className="px-4 py-3">Tên ngành</th>
                <th className="px-4 py-3">Khoa</th>
                <th className="px-4 py-3">Bậc đào tạo</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.MaNganh}>
                  <td className="px-4 py-3 font-semibold">{item.MaNganh}</td>
                  <td className="px-4 py-3">{item.TenNganh}</td>
                  <td className="px-4 py-3">{item.Khoa}</td>
                  <td className="px-4 py-3">{item.BacDaoTao || "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => startEdit(item)}
                      >
                        <Pencil className="mr-1 h-3.5 w-3.5" />
                        Sửa
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDeleting(item)}
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" />
                        Xóa
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && !items.length && (
                <tr key="empty-majors">
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    Chưa có ngành học.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {loading && (
            <p className="p-6 text-center text-slate-500">Đang tải…</p>
          )}
        </CardBody>
      </Card>
      <ModalDialog
        open={open}
        onOpenChange={setOpen}
        title={editing ? "Cập nhật ngành học" : "Thêm ngành học"}
        description="Mã ngành không thể thay đổi sau khi tạo."
      >
        <form className="space-y-4" onSubmit={save}>
          {(
            [
              ["MaNganh", "Mã ngành"],
              ["TenNganh", "Tên ngành"],
              ["Khoa", "Khoa"],
              ["BacDaoTao", "Bậc đào tạo"],
              ["MoTaNgan", "Mô tả ngắn"],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={`major-${key}`}>
                {label}
                {key !== "MoTaNgan" && key !== "BacDaoTao" ? " *" : ""}
              </Label>
              <Input
                id={`major-${key}`}
                required={
                  key === "MaNganh" || key === "TenNganh" || key === "Khoa"
                }
                disabled={key === "MaNganh" && Boolean(editing)}
                value={form[key]}
                onChange={(e) =>
                  setForm((v) => ({ ...v, [key]: e.target.value }))
                }
              />
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Đang lưu…" : "Lưu ngành học"}
            </Button>
          </div>
        </form>
      </ModalDialog>
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(value) => !value && setDeleting(null)}
        title="Xóa ngành học?"
        description={`Bạn chắc chắn muốn xóa ${deleting?.TenNganh ?? ""}? Ngành đang được sách sử dụng sẽ không thể xóa.`}
        onConfirm={remove}
      />
    </div>
  );
}
