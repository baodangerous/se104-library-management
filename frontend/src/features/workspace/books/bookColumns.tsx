import * as React from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { DataTableColumn } from "../../../components/ui/data-table";
import { formatDateVn, formatVnd } from "../../../services/rules/dateUtils";
import type { Sach } from "../../../types/library";

export function buildBookColumns(
  canEdit: boolean,
  canDelete: boolean,
  onEdit: (book: Sach) => void,
  onDelete: (book: Sach) => void,
  onShowCopies: (book: Sach) => void,
  onShowDetails: (book: Sach) => void,
): DataTableColumn<Sach>[] {
  const base: DataTableColumn<Sach>[] = [
    {
      id: "cover",
      header: "Bìa sách",
      cell: ({ row }) => (
        <div className="h-16 w-12 overflow-hidden rounded-md border border-slate-200 bg-slate-100">
          {row.original.AnhBia ? (
            <img
              src={row.original.AnhBia}
              alt={`Bìa sách ${row.original.TenSach}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center px-1 text-center text-[9px] text-slate-400">
              Chưa có bìa
            </div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "MaSach",
      header: "Mã sách",
      cell: ({ row }) => (
        <span className="font-mono text-xs font-semibold text-slate-900">
          {row.original.MaSach}
        </span>
      ),
    },
    {
      accessorKey: "TenSach",
      header: "Tên sách",
      cell: ({ row }) => (
        <div className="min-w-0">
          <p
            className="line-clamp-2 text-sm font-semibold leading-5 text-slate-900"
            title={row.original.TenSach}
          >
            {row.original.TenSach}
          </p>
        </div>
      ),
    },
    {
      id: "authors",
      header: "Tác giả",
      enableSorting: false,
      cell: ({ row }) => (
        <p className="line-clamp-2 text-xs leading-5 text-slate-600" title={row.original.TacGiaList?.join(", ") || "Chưa cập nhật tác giả"}>
          {row.original.TacGiaList?.join(", ") || "Chưa cập nhật tác giả"}
        </p>
      ),
    },
    {
      id: "publisher",
      header: "Nhà xuất bản",
      enableSorting: false,
      cell: ({ row }) => (
        <p className="line-clamp-2 text-xs leading-5 text-slate-600" title={`${row.original.NhaXuatBan} (${row.original.NamXuatBan})`}>
          {row.original.NhaXuatBan} ({row.original.NamXuatBan})
        </p>
      ),
    },
    {
      accessorKey: "TenTheLoai",
      header: "Thể loại",
      cell: ({ row }) => (
        <span className="text-xs text-slate-700">
          {row.original.TenTheLoai}
        </span>
      ),
    },
    {
      id: "copies",
      header: "Số lượng",
      enableSorting: false,
      cell: ({ row }) => {
        const available = Number(row.original.SoLuong ?? 0);
        const borrowed = Number(row.original.SoLuongDangMuon ?? 0);
        const total = Number(row.original.SoLuongTong ?? available + borrowed);
        return (
          <button
            type="button"
            onClick={() => onShowCopies(row.original)}
            className="rounded-md bg-blue-50 px-2.5 py-1.5 text-left hover:bg-blue-100"
            title="Xem thông tin sách"
          >
            <span className="block text-xs font-semibold tabular-nums text-[#0054A6]">{total} quyển</span>
            <span className="mt-0.5 block whitespace-nowrap text-[10px] font-medium tabular-nums text-slate-600">
              Còn {available} · Mượn {borrowed}
            </span>
          </button>
        );
      },
    },
    {
      accessorKey: "TriGia",
      header: "Trị giá",
      cell: ({ row }) => (
        <span className="font-mono text-xs tabular-nums text-slate-700">
          {formatVnd(row.original.TriGia)}
        </span>
      ),
    },
    {
      accessorKey: "TinhTrang",
      header: "Tình trạng",
      cell: ({ row }) => {
        if (canEdit) {
          const remainingCopies = Number(row.original.SoLuong ?? 0);
          return (
            <span className={`text-xs font-semibold tabular-nums ${remainingCopies > 0 ? "text-emerald-700" : "text-rose-700"}`}>
              Còn: {remainingCopies}
            </span>
          );
        }
        const available = row.original.TinhTrang === "Có sẵn";
        return (
          <div className="text-xs">
            <p
              className={
                available
                  ? "text-emerald-700 font-semibold"
                  : "text-amber-700 font-semibold"
              }
            >
              {row.original.TinhTrang}
            </p>
            {!available && row.original.HanTraHienTai ? (
              <p className="text-slate-400 tabular-nums">
                Hạn trả {formatDateVn(row.original.HanTraHienTai)}
              </p>
            ) : null}
          </div>
        );
      },
    },
  ];

  return [
    ...base,
    {
      id: "actions",
      header: "Thao tác",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Xem tất cả thông tin sách ${row.original.TenSach}`}
            onClick={() => onShowDetails(row.original)}
          >
            <MoreHorizontal className="w-4 h-4 text-slate-600" />
          </Button>
          {canEdit ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Sửa sách ${row.original.TenSach}`}
              onClick={() => onEdit(row.original)}
            >
              <Pencil className="w-4 h-4 text-slate-600" />
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Xóa sách ${row.original.TenSach}`}
              onClick={() => onDelete(row.original)}
            >
              <Trash2 className="w-4 h-4 text-red-600" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];
}
