import * as React from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  ImagePlus,
  LoaderCircle,
  Upload,
  X,
} from "lucide-react";
import { bookService, type BookInput } from "../../../services/bookService";
import type { TheLoai } from "../../../types/library";

type ImportStatus = "ready" | "uploading" | "imported" | "failed";

interface ImportRow {
  line: number;
  values: Record<string, string>;
  status: ImportStatus;
  message?: string;
}

const CSV_TEMPLATE = [
  "bookTitle,categoryId,authors,publishedYear,publisher,receivedDate,replacementCost,coverFile,majorId,language,source,subject,featured,description",
  'Nhập môn lập trình,A,"Nguyễn Văn A|Tran Van B",2024,"NXB Đại học Quốc gia TP.HCM",2026-12-01,120000,book-001.jpg,CNTT,Tiếng Việt,Giáo trình UIT,Lập trình,false,Sách mẫu để thay bằng dữ liệu thật',
].join("\r\n");

const HEADER_ALIASES: Record<string, string> = {
  booktitle: "bookTitle",
  tensach: "bookTitle",
  title: "bookTitle",
  categoryid: "categoryId",
  matheloai: "categoryId",
  authors: "authors",
  tacgia: "authors",
  tacgialist: "authors",
  publishedyear: "publishedYear",
  namxuatban: "publishedYear",
  publisher: "publisher",
  nhaxuatban: "publisher",
  receiveddate: "receivedDate",
  ngaynhap: "receivedDate",
  replacementcost: "replacementCost",
  trigia: "replacementCost",
  coverfile: "coverFile",
  anhbiafile: "coverFile",
  imagefile: "coverFile",
  coverimage: "coverImage",
  anhbia: "coverImage",
  imageurl: "coverImage",
  majorid: "majorId",
  manganh: "majorId",
  language: "language",
  ngonngu: "language",
  source: "source",
  nguontailieu: "source",
  subject: "subject",
  chude: "subject",
  featured: "featured",
  noibat: "featured",
  shelfid: "shelfId",
  makesach: "shelfId",
  description: "description",
  mota: "description",
};

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    if (firstLine[i] === '"') {
      if (quoted && firstLine[i + 1] === '"') i += 1;
      else quoted = !quoted;
    } else if (!quoted && firstLine[i] === ",") commas += 1;
    else if (!quoted && firstLine[i] === ";") semicolons += 1;
  }
  return semicolons > commas ? ";" : ",";
}

function parseCsv(text: string): string[][] {
  // Chú thích: Đọc CSV có dấu ngoặc kép để tiêu đề sách chứa dấu phẩy vẫn được giữ nguyên.
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && char === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

function readImportRows(text: string): ImportRow[] {
  const parsed = parseCsv(text);
  const headers = (parsed.shift() || []).map(
    (header) =>
      HEADER_ALIASES[normalizeHeader(header)] || normalizeHeader(header),
  );
  return parsed.map((cells, index) => ({
    line: index + 2,
    values: Object.fromEntries(
      headers.map((header, cellIndex) => [header, cells[cellIndex] || ""]),
    ),
    status: "ready",
  }));
}

function downloadTemplate() {
  const blob = new Blob(["\uFEFF", CSV_TEMPLATE], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "library-books-template.csv";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function display(value: string | undefined): string {
  return value?.trim() || "—";
}

export function DataImportPage() {
  const [categories, setCategories] = React.useState<TheLoai[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = React.useState(false);
  const [rows, setRows] = React.useState<ImportRow[]>([]);
  const [images, setImages] = React.useState<File[]>([]);
  const [imageWarning, setImageWarning] = React.useState("");
  const [readingCsv, setReadingCsv] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const uploadedImages = React.useRef(new Map<string, string>());

  React.useEffect(() => {
    bookService
      .listCategories()
      .then(setCategories)
      .catch((error: unknown) =>
        setRows([
          {
            line: 0,
            values: {},
            status: "failed",
            message:
              error instanceof Error
                ? error.message
                : "Không tải được danh mục.",
          },
        ]),
      )
      .finally(() => setCategoriesLoaded(true));
  }, []);

  const imageNames = React.useMemo(() => {
    const names = new Map<string, File[]>();
    for (const file of images) {
      const key = file.name.trim().toLocaleLowerCase();
      names.set(key, [...(names.get(key) || []), file]);
    }
    return names;
  }, [images]);

  function rowError(row: ImportRow): string | null {
    const values = row.values;
    if (!values.bookTitle || values.bookTitle.length < 2)
      return "Thiếu tên sách (bookTitle).";
    if (!values.categoryId) return "Thiếu mã thể loại (categoryId).";
    if (
      categoriesLoaded &&
      !categories.some((category) => category.MaTheLoai === values.categoryId)
    ) {
      return `Mã thể loại “${values.categoryId}” chưa có trong database.`;
    }
    if (!values.authors?.trim()) return "Thiếu tác giả (authors).";
    if (
      !Number.isInteger(Number(values.publishedYear)) ||
      Number(values.publishedYear) < 1
    )
      return "Năm xuất bản không hợp lệ.";
    if (!values.publisher || values.publisher.length < 2)
      return "Thiếu nhà xuất bản.";
    if (
      values.replacementCost &&
      (!Number.isFinite(Number(values.replacementCost)) ||
        Number(values.replacementCost) < 0)
    )
      return "Trị giá phải là số không âm.";
    if (values.coverFile) {
      const matches =
        imageNames.get(values.coverFile.trim().toLocaleLowerCase()) || [];
      if (matches.length === 0) return `Chưa chọn ảnh “${values.coverFile}”.`;
      if (matches.length > 1)
        return `Có nhiều ảnh trùng tên “${values.coverFile}”; hãy đổi tên để khớp duy nhất.`;
    }
    return null;
  }

  const validCount = rows.filter(
    (row) => !rowError(row) && row.status !== "imported",
  ).length;
  const importedCount = rows.filter((row) => row.status === "imported").length;
  const invalidCount = rows.filter((row) => rowError(row)).length;

  async function handleCsv(file?: File) {
    if (!file) return;
    if (!file.name.toLocaleLowerCase().endsWith(".csv")) {
      setRows([
        {
          line: 0,
          values: {},
          status: "failed",
          message: "Hãy chọn file CSV.",
        },
      ]);
      return;
    }
    setReadingCsv(true);
    try {
      const nextRows = readImportRows(await file.text());
      setRows(nextRows);
      uploadedImages.current.clear();
    } catch {
      setRows([
        {
          line: 0,
          values: {},
          status: "failed",
          message: "Không đọc được file CSV.",
        },
      ]);
    } finally {
      setReadingCsv(false);
    }
  }

  function handleImages(files: FileList | null) {
    const selected = Array.from(files || []);
    const accepted = selected.filter(
      (file) =>
        ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
          file.type,
        ) && file.size <= 8 * 1024 * 1024,
    );
    setImageWarning(
      selected.length === accepted.length
        ? ""
        : `${selected.length - accepted.length} file(s) were skipped. Choose JPEG, PNG, WebP, or GIF images up to 8 MB each.`,
    );
    setImages(accepted);
    uploadedImages.current.clear();
  }

  async function importBooks() {
    const readyRows = rows.filter(
      (row) => !rowError(row) && row.status !== "imported",
    );
    if (!readyRows.length) return;
    setImporting(true);
    for (const row of readyRows) {
      setRows((current) =>
        current.map((item) =>
          item.line === row.line
            ? { ...item, status: "uploading", message: undefined }
            : item,
        ),
      );
      try {
        const values = row.values;
        let coverImage = values.coverImage?.trim() || undefined;
        if (values.coverFile) {
          const file = imageNames.get(
            values.coverFile.trim().toLocaleLowerCase(),
          )?.[0];
          if (!file)
            throw new Error(`Không tìm thấy ảnh “${values.coverFile}”.`);
          coverImage = uploadedImages.current.get(file.name);
          if (!coverImage) {
            coverImage = await bookService.uploadCover(file);
            uploadedImages.current.set(file.name, coverImage);
          }
        }

        const payload: BookInput = {
          TenSach: values.bookTitle,
          MaTheLoai: values.categoryId,
          NamXuatBan: Number(values.publishedYear),
          NhaXuatBan: values.publisher,
          NgayNhap:
            values.receivedDate || new Date().toISOString().slice(0, 10),
          TriGia: values.replacementCost ? Number(values.replacementCost) : 0,
          TacGiaList: values.authors
            .split(/[|;]/)
            .map((author) => author.trim())
            .filter(Boolean),
          MaNganh: values.majorId || undefined,
          NgonNgu: values.language as BookInput["NgonNgu"],
          NguonTaiLieu: values.source as BookInput["NguonTaiLieu"],
          ChuDe: values.subject || undefined,
          NoiBat: /^(true|1|yes|co|có)$/i.test(values.featured || ""),
          bookShelfId: values.shelfId || undefined,
          MoTa: values.description || undefined,
          AnhBia: coverImage,
        };
        await bookService.create(payload);
        setRows((current) =>
          current.map((item) =>
            item.line === row.line
              ? {
                  ...item,
                  status: "imported",
                  message: "Đã thêm vào database.",
                }
              : item,
          ),
        );
      } catch (error) {
        setRows((current) =>
          current.map((item) =>
            item.line === row.line
              ? {
                  ...item,
                  status: "failed",
                  message:
                    error instanceof Error
                      ? error.message
                      : "Không thể nhập dòng dữ liệu.",
                }
              : item,
          ),
        );
      }
    }
    setImporting(false);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">
            Công cụ quản trị
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Nhập sách và ảnh bìa
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Tải CSV và nhiều ảnh cùng lúc. Ảnh được lưu trong Supabase Storage,
            đường dẫn được ghi vào dữ liệu sách.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          <FileDown className="h-4 w-4" /> Tải CSV mẫu
        </button>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-sky-50 text-sky-700">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs text-slate-500">Dòng trong CSV</p>
              <p className="text-xl font-bold text-slate-900">
                {rows.filter((row) => row.line > 0).length}
              </p>
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs text-slate-500">Đã nhập</p>
              <p className="text-xl font-bold text-slate-900">
                {importedCount}
              </p>
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-amber-50 text-amber-700">
              <ImagePlus className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs text-slate-500">Ảnh đã chọn</p>
              <p className="text-xl font-bold text-slate-900">
                {images.length}
              </p>
            </div>
          </div>
        </div>
      </div>

      {categoriesLoaded && categories.length ? (
        <p className="rounded-lg border border-sky-100 bg-sky-50/70 px-4 py-3 text-xs text-sky-900">
          <span className="font-semibold">Mã thể loại đang có:</span>{" "}
          {categories
            .map((category) => `${category.MaTheLoai} — ${category.TenTheLoai}`)
            .join(" · ")}
        </p>
      ) : null}

      <section className="grid gap-5 xl:grid-cols-2">
        <label className="group cursor-pointer rounded-2xl border border-dashed border-slate-300 bg-white p-6 transition hover:border-sky-400 hover:bg-sky-50/30">
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(event) => void handleCsv(event.target.files?.[0])}
          />
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800">
              <Upload className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-900">
                Bước 1 · Chọn file CSV
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Tải danh sách sách. Cột bắt buộc: bookTitle, categoryId,
                authors, publishedYear, publisher.
              </p>
              <p className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-sky-800">
                {readingCsv ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" />
                )}{" "}
                Chọn CSV để xem trước
              </p>
            </div>
          </div>
        </label>

        <label className="group cursor-pointer rounded-2xl border border-dashed border-slate-300 bg-white p-6 transition hover:border-violet-400 hover:bg-violet-50/30">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="sr-only"
            onChange={(event) => handleImages(event.target.files)}
          />
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-800">
              <ImagePlus className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-900">
                Bước 2 · Chọn nhiều ảnh bìa
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Tên file phải khớp cột coverFile trong CSV. Hỗ trợ JPG, PNG,
                WebP, GIF; tối đa 8 MB mỗi ảnh.
              </p>
              <p className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-violet-800">
                <ImagePlus className="h-4 w-4" /> Chọn ảnh từ máy tính
              </p>
            </div>
          </div>
          {images.length ? (
            <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
              {images
                .slice(0, 4)
                .map((image) => image.name)
                .join(" · ")}
              {images.length > 4 ? ` · +${images.length - 4} ảnh` : ""}
            </p>
          ) : null}
          {imageWarning ? (
            <p className="mt-3 text-xs font-medium text-rose-700">
              {imageWarning}
            </p>
          ) : null}
        </label>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">Xem trước dữ liệu</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tác giả trong CSV phân cách bằng dấu |. Ngày nhập bỏ trống sẽ dùng
              ngày hiện tại.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-emerald-700">{validCount} hợp lệ</span>
            <span className="text-rose-700">{invalidCount} cần sửa</span>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <BookOpen className="h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Chưa có dữ liệu để nhập
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Tải mẫu CSV, điền thông tin sách và chọn file ở bước 1.
            </p>
          </div>
        ) : (
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[950px] border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  {[
                    "Dòng",
                    "Tên sách",
                    "Thể loại",
                    "Tác giả",
                    "Năm",
                    "Ảnh bìa",
                    "Trạng thái",
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="border-b border-slate-200 px-4 py-3 font-semibold"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((row) => row.line > 0)
                  .map((row) => {
                    const error = rowError(row);
                    return (
                      <tr
                        key={row.line}
                        className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3 tabular-nums text-slate-400">
                          {row.line}
                        </td>
                        <td
                          className="max-w-[240px] truncate px-4 py-3 font-medium text-slate-800"
                          title={row.values.bookTitle}
                        >
                          {display(row.values.bookTitle)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {display(row.values.categoryId)}
                        </td>
                        <td className="max-w-[170px] truncate px-4 py-3 text-slate-600">
                          {display(row.values.authors)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {display(row.values.publishedYear)}
                        </td>
                        <td className="max-w-[180px] truncate px-4 py-3 text-slate-600">
                          {display(
                            row.values.coverFile || row.values.coverImage,
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.status === "uploading" ? (
                            <span className="inline-flex items-center gap-1.5 text-sky-700">
                              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />{" "}
                              Đang nhập
                            </span>
                          ) : row.status === "imported" ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700">
                              <Check className="h-3.5 w-3.5" /> Hoàn tất
                            </span>
                          ) : error || row.status === "failed" ? (
                            <span
                              className="inline-flex items-center gap-1.5 text-rose-700"
                              title={row.message || error || ""}
                            >
                              <X className="h-3.5 w-3.5" />{" "}
                              {row.message || error}
                            </span>
                          ) : (
                            <span className="text-slate-500">Sẵn sàng</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {rows
                  .filter((row) => row.line === 0)
                  .map((row, index) => (
                    <tr key={`load-error-${index}`}>
                      <td colSpan={7} className="px-4 py-4 text-rose-700">
                        {row.message}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" /> Nhập
            theo từng dòng; nếu một dòng lỗi, các dòng còn lại vẫn tiếp tục.
          </p>
          <button
            type="button"
            disabled={importing || validCount === 0 || !categoriesLoaded}
            onClick={() => void importBooks()}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0054A6] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#004483] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {importing ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {importing
              ? "Đang nhập dữ liệu…"
              : `Nhập ${validCount} sách vào database`}
          </button>
        </div>
      </section>

      {!categoriesLoaded ? (
        <p className="text-center text-xs text-slate-400">
          Đang tải danh mục thể loại để kiểm tra mã…
        </p>
      ) : null}
    </div>
  );
}
