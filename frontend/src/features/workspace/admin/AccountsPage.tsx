import { mayGrant } from "@se104/library-shared/lib/permissions";
import * as React from "react";
import {
  Check,
  LockKeyhole,
  Pencil,
  ShieldCheck,
  ShieldPlus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Card, CardBody, CardHeader } from "../../../components/ui/card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/ui/data-table";
import { ConfirmDialog } from "../../../components/ui/dialog";
import { SegmentedTabs } from "../../../components/ui/segmented-tabs";
import { WorkspacePageHeader } from "../../../components/ui/workspace-header";
import { operationalService } from "../../../services/operationalService";
import { formatDateVn } from "../../../services/rules/dateUtils";
import type {
  ChiNhanh,
  PhamViChiNhanh,
  QuyenItem,
  TaiKhoan,
  UserRole,
  VaiTroItem,
  VaiTroQuyen,
} from "../../../types/library";
import { AccountFormModal } from "./AccountFormModal";
import { PermissionsCatalogPanel } from "./PermissionsCatalogPanel";
import { RoleGroupsPanel } from "./RoleGroupsPanel";
import { useAccounts } from "./useAccounts";

const ROLE_TEXT: Partial<Record<UserRole, string>> = {
  ADMIN: "Quản trị hệ thống",
  LIBRARIAN: "Thủ thư",
  READER: "Độc giả",
};
const BUILT_IN_ROLES: VaiTroItem[] = [
  { MaVaiTro: "ADMIN", TenVaiTro: "Quản trị hệ thống", HeThong: true },
  { MaVaiTro: "LIBRARIAN", TenVaiTro: "Thủ thư", HeThong: true },
  { MaVaiTro: "READER", TenVaiTro: "Độc giả", HeThong: true },
];
const roleLabel = (role: UserRole, roles: VaiTroItem[] = []) =>
  ROLE_TEXT[role] || roles.find((item) => item.MaVaiTro === role)?.TenVaiTro?.trim() || role;

export function AccountsPage({ currentRole, view }: { currentRole: UserRole; view: "users" | "permissions" }) {
  const state = useAccounts();
  const [tab, setTab] = React.useState<"accounts" | "matrix" | "catalog">(view === "permissions" ? "matrix" : "accounts");
  const [matrixError, setMatrixError] = React.useState(false);
  const [showUnassignedPermissions, setShowUnassignedPermissions] = React.useState(false);
  const [pendingPermissions, setPendingPermissions] = React.useState<Record<string, boolean>>({});
  const [savingPermissions, setSavingPermissions] = React.useState(false);
  const [availableRoles, setAvailableRoles] = React.useState<VaiTroItem[]>([]);
  const [matrix, setMatrix] = React.useState<{
    permissions: QuyenItem[];
    roles: VaiTroItem[];
    rolePermissions: VaiTroQuyen[];
    branchScopes: PhamViChiNhanh[];
    branches: ChiNhanh[];
  } | null>(null);

  const loadMatrix = React.useCallback(async () => {
    setMatrixError(false);
    try {
      const data = await operationalService.getPermissionMatrix();
      setMatrix(data);
      setAvailableRoles(Array.isArray(data.roles) ? data.roles : BUILT_IN_ROLES);
    } catch {
      setMatrix(null);
      setMatrixError(true);
    }
  }, []);

  React.useEffect(() => {
    void operationalService.listRoles().then((roles) => {
      if (Array.isArray(roles)) setAvailableRoles(roles);
    }).catch(() => setAvailableRoles((roles) => roles.length ? roles : BUILT_IN_ROLES));
  }, []);

  React.useEffect(() => {
    if (tab === "matrix") void loadMatrix();
  }, [tab, loadMatrix]);

  React.useEffect(() => {
    setTab(view === "permissions" ? "matrix" : "accounts");
  }, [view]);

  function permissionKey(role: string, permission: string) {
    return `${role}::${permission}`;
  }

  function handleTogglePerm(role: string, maQuyen: string, enabled: boolean) {
    setPendingPermissions((current) => ({
      ...current,
      [permissionKey(role, maQuyen)]: enabled,
    }));
  }

  async function handleSavePermissions() {
    const changes = Object.entries(pendingPermissions);
    if (!changes.length || savingPermissions) return;
    setSavingPermissions(true);
    try {
      for (const [key, enabled] of changes) {
        const [role, maQuyen] = key.split("::");
        if (!role || !maQuyen) continue;
        await operationalService.toggleRolePermission({ MaVaiTro: role, MaQuyen: maQuyen, enabled });
      }
      await loadMatrix();
      setPendingPermissions({});
      toast.success("Đã lưu thay đổi phân quyền.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật phân quyền.",
      );
    } finally {
      setSavingPermissions(false);
    }
  }

  const columns = React.useMemo<DataTableColumn<TaiKhoan>[]>(
    () => [
      {
        accessorKey: "TenDangNhap",
        header: "Tên đăng nhập",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-[#0054A6]">
            {row.original.TenDangNhap}
          </span>
        ),
      },
      {
        accessorKey: "HoTen",
        header: "Họ tên",
        cell: ({ row }) => (
          <span className="font-medium text-slate-900">
            {row.original.HoTen}
          </span>
        ),
      },
      {
        accessorKey: "Email",
        header: "Email đăng nhập",
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">
            {row.original.Email || "Chưa liên kết"}
          </span>
        ),
      },
      {
        accessorKey: "VaiTro",
        header: "Vai trò",
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-slate-700">
            {roleLabel(row.original.VaiTro, availableRoles)}
          </span>
        ),
      },
      {
        accessorKey: "MaDocGia",
        header: "Mã độc giả",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-500">
            {row.original.MaDocGia || "—"}
          </span>
        ),
      },
      {
        accessorKey: "TrangThai",
        header: "Trạng thái",
        cell: ({ row }) => (
          <span
            className={`text-xs font-semibold ${
              row.original.TrangThai === "ACTIVE"
                ? "text-emerald-700"
                : row.original.TrangThai === "PENDING" || row.original.TrangThai === "PENDING_APPROVAL"
                  ? "text-amber-700"
                  : "text-rose-700"
            }`}
          >
            {row.original.TrangThai === "ACTIVE"
              ? "Hoạt động"
              : row.original.TrangThai === "LOCKED"
                ? "Đã khóa"
                : row.original.TrangThai === "PENDING"
                  ? "Chờ xác nhận email"
                  : row.original.TrangThai === "PENDING_APPROVAL"
                    ? "Chờ duyệt tài khoản"
                  : "Chưa rõ"}
          </span>
        ),
      },
      {
        accessorKey: "NgayTao",
        header: "Ngày tạo",
        cell: ({ row }) => (
          <span className="text-xs text-slate-500 tabular-nums">
            {formatDateVn(row.original.NgayTao)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            {row.original.TrangThai === "PENDING" ? (
              <Button
                variant="outline"
                size="sm"
                disabled={state.saving}
                onClick={() => state.resendActivation(row.original)}
              >
                Gửi lại thư mời
              </Button>
            ) : row.original.TrangThai === "PENDING_APPROVAL" ? (
              <span className="px-2 text-xs font-medium text-amber-700">Duyệt tại Độc giả → Chờ duyệt</span>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Sửa tài khoản"
                onClick={() => state.openEdit(row.original)}
              >
                <Pencil className="w-3.5 h-3.5 text-slate-600" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Xóa tài khoản"
              onClick={() => state.setDeleting(row.original)}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
            </Button>
          </div>
        ),
      },
    ],
    [state],
  );

  const assignedPermissions = matrix?.permissions.filter((permission) =>
    matrix.rolePermissions.some((item) => item.MaQuyen === permission.MaQuyen),
  ) ?? [];
  const unassignedPermissionCount = (matrix?.permissions.length ?? 0) - assignedPermissions.length;
  const visiblePermissions = showUnassignedPermissions ? matrix?.permissions ?? [] : assignedPermissions;

  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Quản trị & Bảo mật"
        title={view === "users" ? "Thông tin người dùng" : "Phân quyền"}
        description={view === "users" ? "Xem và cập nhật hồ sơ, vai trò, trạng thái và liên kết thẻ độc giả." : undefined}
        actions={view === "users" ? (
          <Button onClick={state.openCreate} size="sm" className="gap-1.5">
            <ShieldPlus className="w-4 h-4" /> Tạo tài khoản
          </Button>
        ) : undefined}
      />

      {view === "permissions" && <SegmentedTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "matrix", label: "Ma trận phân quyền", icon: ShieldCheck },
          { id: "catalog", label: "Danh mục quyền", icon: LockKeyhole },
        ]}
      />}

      {view === "users" ? (
        <Card>
          <CardHeader
            title="Thông tin người dùng"
            description={`Hồ sơ tài khoản, vai trò, trạng thái và liên kết thẻ độc giả · ${state.accounts.length} tài khoản`}
          />
          <CardBody className="p-0">
            {state.loading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Đang tải dữ liệu...
              </div>
            ) : (
              <DataTable columns={columns} data={state.accounts} />
            )}
          </CardBody>
        </Card>
      ) : tab === "matrix" ? (
        <div className="space-y-5">
          <RoleGroupsPanel onChanged={loadMatrix} />
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900">Ma trận phân quyền theo chức năng</h2>
                {!!unassignedPermissionCount && (
                  <Button variant="outline" size="sm" onClick={() => setShowUnassignedPermissions((value) => !value)}>
                    {showUnassignedPermissions ? "Ẩn chức năng chưa cấp" : `Hiện ${unassignedPermissionCount} chức năng chưa cấp`}
                  </Button>
                )}
              </div>
            </div>
            <table className="w-full min-w-[760px] text-sm text-left">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="w-[52%] px-5 py-3">Chức năng</th>
                  {(availableRoles).map((r) => (
                    <th key={r.MaVaiTro} className="px-3 py-3 text-center">
                      {roleLabel(r.MaVaiTro, availableRoles)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!visiblePermissions.length && (
                  <tr>
                    <td colSpan={(availableRoles.length || 3) + 1} className="p-5 text-center text-slate-500">
                      {matrixError ? (
                        <>
                          Không tải được phân quyền.{" "}
                          <Button variant="outline" onClick={loadMatrix}>
                            Thử lại
                          </Button>
                        </>
                      ) : matrix && !matrix.permissions.length ? (
                        "Chưa có quyền chức năng nào được cấu hình."
                      ) : matrix ? (
                        "Không có chức năng nào đang được cấp quyền."
                      ) : (
                        "Đang tải phân quyền…"
                      )}
                    </td>
                  </tr>
                )}
                {visiblePermissions.map((p) => (
                  <tr key={p.MaQuyen} className="transition-colors hover:bg-blue-50/40">
                    <td className="px-5 py-3.5">
                      <span className="font-semibold text-slate-900">{p.TenQuyen}</span>
                    </td>
                    {(availableRoles).map(
                      ({ MaVaiTro: role }) => {
                        if (role === "ADMIN") {
                          return (
                            <td
                              key={role}
                              className="bg-slate-50/60 px-3 py-3.5 text-center"
                            >
                              <Check
                                size={18}
                                className="mx-auto text-emerald-700"
                                aria-hidden="true"
                              />
                              <span className="sr-only">Luôn có quyền</span>
                            </td>
                          );
                        }
                        if (!mayGrant(role, p.MaQuyen)) {
                          return (
                            <td
                              key={role}
                              className="px-3 py-3.5 text-center text-slate-400"
                              title="Không áp dụng cho vai trò này"
                            >
                              —
                            </td>
                          );
                        }
                        const savedChecked = matrix?.rolePermissions.some(
                          (rp) =>
                            rp.MaVaiTro === role && rp.MaQuyen === p.MaQuyen,
                        ) ?? false;
                        const checked = pendingPermissions[permissionKey(role, p.MaQuyen)] ?? savedChecked;
                        return (
                          <td key={role} className="px-3 py-3.5 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${roleLabel(role, availableRoles)} – ${p.TenQuyen}`}
                              checked={checked}
                              disabled={currentRole !== "ADMIN"}
                              onChange={(e) =>
                                handleTogglePerm(
                                  role,
                                  p.MaQuyen,
                                  e.target.checked,
                                )
                              }
                              className="h-4 w-4 accent-[#0054A6] cursor-pointer"
                            />
                          </td>
                        );
                      },
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
              <p className="text-sm text-slate-500">
                {Object.keys(pendingPermissions).length
                  ? `${Object.keys(pendingPermissions).length} thay đổi chưa lưu`
                  : "Chọn quyền cần thay đổi, sau đó bấm lưu."}
              </p>
              <div className="flex items-center gap-2">
                {Object.keys(pendingPermissions).length > 0 && (
                  <Button variant="outline" disabled={savingPermissions} onClick={() => setPendingPermissions({})}>
                    Hủy
                  </Button>
                )}
                <Button disabled={!Object.keys(pendingPermissions).length || savingPermissions || currentRole !== "ADMIN"} onClick={handleSavePermissions}>
                  {savingPermissions ? "Đang lưu…" : `Lưu thay đổi${Object.keys(pendingPermissions).length ? ` (${Object.keys(pendingPermissions).length})` : ""}`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <PermissionsCatalogPanel />
      )}

      <AccountFormModal
        open={state.modalOpen}
        editing={state.editing}
        form={state.form}
        readers={state.readers}
        roles={availableRoles}
        currentRole={currentRole}
        saving={state.saving}
        onOpenChange={state.setModalOpen}
        onChangeForm={state.setForm}
        onSubmit={state.handleSubmit}
      />

      <ConfirmDialog
        open={Boolean(state.deleting)}
        onOpenChange={(open) => !open && state.setDeleting(null)}
        title="Xác nhận xóa tài khoản"
        description={
          state.deleting
            ? `Bạn có chắc chắn muốn xóa tài khoản "${state.deleting.TenDangNhap}"?`
            : ""
        }
        onConfirm={state.confirmDelete}
      />
    </div>
  );
}
