import * as React from "react";
import { cn } from "../../lib/utils";
import { portalService } from "../../services/portalService";
import type { Sach } from "../../types/library";
import type { ChuongTrinhDaoTao } from "../../types/portal";
import { MajorBooksPanel } from "./MajorBooksPanel";

const PROGRAM_FILTERS: Array<"ALL" | ChuongTrinhDaoTao> = [
  "ALL",
  "ĐH chính quy",
  "CT Tiếng Anh",
  "Sau ĐH",
];

interface MajorsCatalogPageProps {
  books: Sach[];
  onSelectBook: (book: Sach) => void;
}

export function MajorsCatalogPage({
  books,
  onSelectBook,
}: MajorsCatalogPageProps) {
  const UIT_MAJORS = React.useMemo(
    () =>
      portalService
        .listMajors()
        .filter((major) => Boolean(major?.MaNganh))
        .map((major) => ({
          ...major,
          ChuongTrinh: Array.isArray(major.ChuongTrinh)
            ? major.ChuongTrinh
            : [],
        })),
    [],
  );
  const [program, setProgram] = React.useState<"ALL" | ChuongTrinhDaoTao>(
    "ALL",
  );
  const [selectedMajor, setSelectedMajor] = React.useState<string>("ATTT");

  const visibleMajors = React.useMemo(
    () =>
      program === "ALL"
        ? UIT_MAJORS
        : UIT_MAJORS.filter((m) => m.ChuongTrinh.includes(program)),
    [program, UIT_MAJORS],
  );

  React.useEffect(() => {
    if (
      !visibleMajors.some((m) => m.MaNganh === selectedMajor) &&
      visibleMajors[0]
    ) {
      setSelectedMajor(visibleMajors[0].MaNganh);
    }
  }, [visibleMajors, selectedMajor]);

  const activeMajor =
    UIT_MAJORS.find((m) => m.MaNganh === selectedMajor) || visibleMajors[0];
  const majorBooks = books.filter((b) => b.MaNganh === activeMajor?.MaNganh);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Cơ sở dữ liệu 12 ngành đào tạo UIT
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Tra cứu nhanh giáo trình cốt lõi, sách tham khảo ngoại văn và luận
            văn theo từng ngành.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PROGRAM_FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setProgram(item)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                program === item
                  ? "bg-[#0054A6] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200/70",
              )}
            >
              {item === "ALL" ? "Tất cả bậc đào tạo" : item}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {visibleMajors.map((major, index) => {
          const count = books.filter((b) => b.MaNganh === major.MaNganh).length;
          const active = activeMajor?.MaNganh === major.MaNganh;
          return (
            <button
              key={`${major.MaNganh || major.TenNganh || "major"}-${index}`}
              type="button"
              onClick={() => setSelectedMajor(major.MaNganh)}
              className={cn(
                "text-left rounded-xl border overflow-hidden transition-all cursor-pointer flex flex-col justify-between group",
                active
                  ? "bg-[#0054A6] text-white border-[#0054A6] shadow-md ring-2 ring-[#0284C7]/40"
                  : "bg-white text-slate-900 border-slate-200 hover:border-[#0054A6]/50 hover:shadow-sm",
              )}
            >
              <div className="relative w-full aspect-[35/24] overflow-hidden bg-slate-900">
                <img
                  src={
                    major.HinhAnh || `/resources/majors/${major.MaNganh}.jpg`
                  }
                  alt={major.TenNganh}
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute top-2 inset-x-2.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-950/65 text-white backdrop-blur-xs">
                    {major.MaNganh}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/20 text-white backdrop-blur-xs">
                    {count} học liệu
                  </span>
                </div>
              </div>
              <div className="p-3.5">
                <h2 className="text-sm font-bold leading-snug">
                  {major.TenNganh}
                </h2>
                <p
                  className={cn(
                    "text-[11px] mt-1 line-clamp-1",
                    active ? "text-sky-100" : "text-slate-500",
                  )}
                >
                  {major.Khoa}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {activeMajor ? (
        <MajorBooksPanel
          major={activeMajor}
          books={majorBooks}
          onSelectBook={onSelectBook}
        />
      ) : null}
    </div>
  );
}
