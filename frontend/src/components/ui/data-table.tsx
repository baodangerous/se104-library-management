import * as React from "react";
import {
  flexRender,
  type RowData,
  type SortingState,
} from "@tanstack/react-table";
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from "@tanstack/react-table/legacy";
import { ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "./button";

export type DataTableColumn<TData extends RowData> = LegacyColumnDef<
  TData,
  any
>;

interface DataTableProps<TData extends RowData> {
  columns: DataTableColumn<TData>[];
  data: TData[];
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
  resizable?: boolean;
}

export function DataTable<TData extends RowData>({
  columns,
  data,
  loading = false,
  emptyTitle = "Chưa có dữ liệu",
  emptyDescription = "Không tìm thấy bản ghi phù hợp với điều kiện lọc hiện tại.",
  pageSize = 10,
  resizable = false,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnWidths, setColumnWidths] = React.useState<Record<string, number>>({});

  const table = useLegacyTable<TData>({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: { pageIndex: 0, pageSize },
    },
  });

  if (loading) {
    return (
      <div className="divide-y divide-slate-100">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="px-6 py-3.5 flex items-center gap-4">
            <div className="h-4 w-16 rounded bg-slate-100 animate-pulse" />
            <div className="h-4 flex-1 rounded bg-slate-100 animate-pulse" />
            <div className="h-4 w-28 rounded bg-slate-100 animate-pulse" />
            <div className="h-4 w-20 rounded bg-slate-100 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="px-6 py-12 text-center">
        <p className="text-sm font-medium text-slate-900">{emptyTitle}</p>
        <p className="text-xs text-slate-500 mt-1">{emptyDescription}</p>
      </div>
    );
  }

  const pageCount = table.getPageCount();
  const currentPage = table.getState().pagination.pageIndex + 1;

  function startResize(event: React.PointerEvent<HTMLDivElement>, columnId: string) {
    if (!resizable) return;
    event.preventDefault();
    const startX = event.clientX;
    const header = event.currentTarget.parentElement;
    const startWidth = header?.getBoundingClientRect().width ?? 150;
    const onMove = (moveEvent: PointerEvent) => {
      const nextWidth = Math.max(84, Math.min(720, startWidth + moveEvent.clientX - startX));
      setColumnWidths((current) => ({ ...current, [columnId]: nextWidth }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className={cn("w-full text-left border-collapse", resizable && "min-w-max table-fixed")}>
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="border-b border-slate-200 bg-slate-50/90"
              >
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  return (
                    <th
                      key={header.id}
                      style={columnWidths[header.column.id] ? { width: columnWidths[header.column.id], minWidth: columnWidths[header.column.id] } : undefined}
                      className="relative px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap"
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors cursor-pointer"
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                      {resizable && !header.isPlaceholder ? (
                        <div
                          role="separator"
                          aria-label={`Điều chỉnh độ rộng cột ${String(header.column.columnDef.header ?? header.column.id)}`}
                          aria-orientation="vertical"
                          onPointerDown={(event) => startResize(event, header.column.id)}
                          className="absolute right-0 top-0 z-10 h-full w-2 cursor-col-resize touch-none hover:bg-[#0054A6]/20"
                        />
                      ) : null}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className="odd:bg-white even:bg-slate-50/35 hover:bg-blue-50/60 transition-colors"
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    style={columnWidths[cell.column.id] ? { width: columnWidths[cell.column.id], minWidth: columnWidths[cell.column.id] } : undefined}
                    className={cn("px-4 py-3 text-slate-700 align-middle")}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pageCount > 1 ? (
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
          <span className="tabular-nums">
            Hiển thị {table.getRowModel().rows.length} / {data.length} bản ghi ·
            Trang {currentPage} / {pageCount}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Trang trước"
            >
              <ChevronLeft className="w-4 h-4" />
              Trước
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Trang sau"
            >
              Sau
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
