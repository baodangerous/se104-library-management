import * as React from "react";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { formatDateVn, formatVnd } from "../../../services/rules/dateUtils";
import type { Sach } from "../../../types/library";

export function BookDetailsDialog({
  book,
  onOpenChange,
  onEdit,
}: {
  book: Sach | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (book: Sach) => void;
}) {
  return (
    <ModalDialog
      open={Boolean(book)}
      onOpenChange={onOpenChange}
      title={book ? `Thông tin sách · ${book.MaSach}` : "Thông tin sách"}
      maxWidthClass="max-w-3xl"
    >
      {book && (
        <div className="space-y-5">
          <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row">
            <div className="h-40 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
              {book.AnhBia ? (
                <img
                  src={book.AnhBia}
                  alt={`Bìa sách ${book.TenSach}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center p-3 text-center text-xs text-slate-400">
                  Chưa có ảnh bìa
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#0054A6]">
                    {book.MaSach}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">
                    {book.TenSach}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {book.TacGiaList?.join(", ") || "Đang cập nhật"}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onEdit(book);
                  }}
                >
                  Chỉnh sửa
                </Button>
              </div>
              <dl className="mt-4 grid grid-cols-1 gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="inline text-slate-500">Thể loại: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {book.TenTheLoai}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Nhà xuất bản: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {book.NhaXuatBan}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Năm xuất bản: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {book.NamXuatBan}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Ngày nhập: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {formatDateVn(book.NgayNhap)}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Ngôn ngữ: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {book.NgonNgu || "Đang cập nhật"}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Nguồn: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {book.NguonTaiLieu || "Đang cập nhật"}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Chủ đề: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {book.ChuDe || "Đang cập nhật"}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Trị giá: </dt>
                  <dd className="inline font-medium text-slate-800">
                    {formatVnd(book.TriGia)}
                  </dd>
                </div>
                {book.MoTa ? (
                  <div className="sm:col-span-2">
                    <dt className="inline text-slate-500">Mô tả: </dt>
                    <dd className="inline text-slate-700">{book.MoTa}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </section>
        </div>
      )}
    </ModalDialog>
  );
}
