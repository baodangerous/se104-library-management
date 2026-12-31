import * as React from "react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import {
  FieldLabel,
  SelectInput,
  TextInput,
} from "../../../components/ui/input";
import type {
  BookEntryOptionKind,
  BookInput,
} from "../../../services/bookService";
import { bookService } from "../../../services/bookService";
import { validateBookIntake } from "../../../services/rules/catalogRules";
import { todayIsoDate } from "../../../services/rules/dateUtils";
import type { Sach, ThamSo, TheLoai } from "../../../types/library";
import type { NganhHoc } from "../../../types/portal";

interface BookFormState {
  tenSach: string;
  maTheLoai: string;
  theLoaiText: string;
  tacGiaRaw: string;
  namXuatBan: string;
  nhaXuatBan: string;
  ngayNhap: string;
  triGia: string;
  anhBia: string;
  maNganh: string;
  nganhText: string;
  ngonNgu: string;
  nguonTaiLieu: string;
  chuDe: string;
  moTa: string;
  noiBat: boolean;
  soLuong: string;
}

function buildBookForm(
  editing: Sach | null,
  categories: TheLoai[],
  majors: NganhHoc[],
): BookFormState {
  return editing
    ? {
        tenSach: editing.TenSach,
        maTheLoai: editing.MaTheLoai,
        theLoaiText:
          categories.find(
            (category) =>
              String(category?.MaTheLoai || "") ===
              String(editing.MaTheLoai || ""),
          )?.TenTheLoai ||
          editing.TenTheLoai ||
          editing.MaTheLoai,
        tacGiaRaw: editing.TacGiaList.join(", "),
        namXuatBan: String(editing.NamXuatBan),
        nhaXuatBan: editing.NhaXuatBan,
        ngayNhap: editing.NgayNhap,
        triGia: String(editing.TriGia),
        anhBia: editing.AnhBia || "",
        maNganh: editing.MaNganh || "CNTT",
        nganhText:
          majors.find((major) => major.MaNganh === editing.MaNganh)?.TenNganh ||
          editing.TenNganh ||
          editing.MaNganh ||
          "Công nghệ thông tin",
        ngonNgu: editing.NgonNgu || "Tiếng Việt",
        nguonTaiLieu: editing.NguonTaiLieu || "Giáo trình UIT",
        chuDe: editing.ChuDe || "",
        moTa: editing.MoTa || "",
        noiBat: Boolean(editing.NoiBat),
        soLuong: String(editing.SoLuong ?? 1),
      }
    : {
        tenSach: "",
        maTheLoai: categories[0]?.MaTheLoai || "",
        theLoaiText:
          categories[0]?.TenTheLoai || categories[0]?.MaTheLoai || "",
        tacGiaRaw: "",
        namXuatBan: String(new Date().getFullYear()),
        nhaXuatBan: "NXB ĐHQG-HCM",
        ngayNhap: todayIsoDate(),
        triGia: "125000",
        anhBia: "",
        maNganh: "CNTT",
        nganhText:
          majors.find((major) => major.MaNganh === "CNTT")?.TenNganh ||
          "Công nghệ thông tin",
        ngonNgu: "Tiếng Việt",
        nguonTaiLieu: "Giáo trình UIT",
        chuDe: "",
        moTa: "",
        noiBat: false,
        soLuong: "1",
      };
}

interface BookFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Sach | null;
  categories: TheLoai[];
  majors: NganhHoc[];
  books: Sach[];
  thamSo: ThamSo | null;
  onSave: (
    editing: Sach | null,
    payload: BookInput,
    mode?: "new-entry" | "add-quantity",
  ) => Promise<void>;
}

export function BookFormModal({
  open,
  onOpenChange,
  editing,
  categories,
  majors,
  books,
  thamSo,
  onSave,
}: BookFormModalProps) {
  const [saving, setSaving] = React.useState(false);
  const [duplicateBook, setDuplicateBook] = React.useState<Sach | null>(null);
  const [pendingPayload, setPendingPayload] = React.useState<BookInput | null>(null);
  const [form, setForm] = React.useState<BookFormState>(() =>
    buildBookForm(null, categories, majors),
  );
  const [coverFile, setCoverFile] = React.useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = React.useState("");
  const [uploadingCover, setUploadingCover] = React.useState(false);
  const [managedOptions, setManagedOptions] = React.useState<
    Record<BookEntryOptionKind, string[]>
  >({ publisher: [], language: [], source: [], subject: [] });

  React.useEffect(() => {
    let active = true;
    const kinds: BookEntryOptionKind[] = [
      "publisher",
      "language",
      "source",
      "subject",
    ];
    Promise.all(
      kinds.map((kind) => bookService.listEntryOptions(kind).catch(() => [])),
    ).then((values) => {
      if (active)
        setManagedOptions(
          Object.fromEntries(
            kinds.map((kind, index) => [kind, values[index]]),
          ) as Record<BookEntryOptionKind, string[]>,
        );
    });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (open) {
      setForm(buildBookForm(editing, categories, majors));
      setCoverFile(null);
      setDuplicateBook(null);
      setPendingPayload(null);
    }
  }, [open, editing, categories, majors]);

  const suggestions = React.useMemo(
    () => ({
      publishers: [
        ...new Set([
          ...managedOptions.publisher,
          ...books.map((book) => book.NhaXuatBan).filter(Boolean),
        ]),
      ].sort(),
      authors: [
        ...new Set(
          books.flatMap((book) => book.TacGiaList || []).filter(Boolean),
        ),
      ].sort(),
      subjects: [
        ...new Set([
          ...managedOptions.subject,
          ...books
            .map((book) => book.ChuDe)
            .filter((value): value is string => Boolean(value)),
        ]),
      ].sort(),
      languages: [
        ...new Set([
          "Tiếng Việt",
          "Tiếng Anh",
          ...managedOptions.language,
          ...books.map((book) => book.NgonNgu).filter(Boolean),
        ]),
      ].sort(),
      sources: [
        ...new Set([
          "Giáo trình UIT",
          "Luận văn UIT",
          "Sách Tiếng Việt",
          "Sách Ngoại văn",
          ...managedOptions.source,
          ...books.map((book) => book.NguonTaiLieu).filter(Boolean),
        ]),
      ].sort(),
    }),
    [books, managedOptions],
  );

  React.useEffect(() => {
    if (!coverFile) {
      setCoverPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(coverFile);
    setCoverPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [coverFile]);

  const liveCheck = React.useMemo(() => {
    if (!thamSo || !form.namXuatBan || !form.ngayNhap) return null;
    return validateBookIntake(
      Number(form.namXuatBan),
      form.ngayNhap,
      Number(form.triGia || 0),
      thamSo,
    );
  }, [form.namXuatBan, form.ngayNhap, form.triGia, thamSo]);

  const setField = (key: keyof BookFormState, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  function buildPayload(): BookInput {
    const authors = form.tacGiaRaw.split(",").map((author) => author.trim()).filter(Boolean);
    return {
      TenSach: form.tenSach.trim(),
      MaTheLoai: form.maTheLoai,
      NamXuatBan: Number(form.namXuatBan),
      NhaXuatBan: form.nhaXuatBan.trim(),
      NgayNhap: form.ngayNhap,
      TriGia: Number(form.triGia),
      TacGiaList: authors,
      AnhBia: form.anhBia || undefined,
      MaNganh: form.maNganh || undefined,
      NgonNgu: form.ngonNgu as BookInput["NgonNgu"],
      NguonTaiLieu: form.nguonTaiLieu as BookInput["NguonTaiLieu"],
      ChuDe: form.chuDe.trim() || undefined,
      MoTa: form.moTa.trim() || undefined,
      NoiBat: form.noiBat,
      SoLuong: Math.max(0, Number(form.soLuong) || 0),
    };
  }

  async function persist(payload: BookInput, target: Sach | null, mode: "new-entry" | "add-quantity" = "new-entry") {
    let nextPayload = payload;
    if (coverFile && mode !== "add-quantity") {
      setUploadingCover(true);
      try {
        nextPayload = { ...payload, AnhBia: await bookService.uploadCover(coverFile) };
      } finally {
        setUploadingCover(false);
      }
    }
    await onSave(target, nextPayload, mode);
    setDuplicateBook(null);
    setPendingPayload(null);
    onOpenChange(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.maTheLoai) {
      toast.error("Vui lòng chọn thể loại từ danh sách gợi ý.");
      return;
    }
    const authors = form.tacGiaRaw.split(",").map((s) => s.trim()).filter(Boolean);
    if (authors.length === 0) {
      toast.error("Vui lòng nhập ít nhất 1 tên tác giả.");
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      if (!editing) {
        const duplicate = await bookService.findDuplicate(payload);
        if (duplicate) {
          setDuplicateBook(duplicate);
          setPendingPayload(payload);
          return;
        }
      }
      await persist(payload, editing);
    } catch (err) {
      setUploadingCover(false);
      toast.error(
        err instanceof Error ? err.message : "Không thể lưu thông tin sách.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function addToExistingBook() {
    if (!duplicateBook || !pendingPayload) return;
    const quantity = Math.max(1, Number(pendingPayload.SoLuong) || 1);
    const currentQuantity = Math.max(0, Number(duplicateBook.SoLuong) || 0);
    const totalQuantity = currentQuantity + quantity;
    if (totalQuantity > 500) {
      toast.error("Tổng số lượng đầu sách không được vượt quá 500 quyển.");
      return;
    }
    const existingPayload: BookInput = {
      TenSach: duplicateBook.TenSach,
      MaTheLoai: duplicateBook.MaTheLoai,
      NamXuatBan: duplicateBook.NamXuatBan,
      NhaXuatBan: duplicateBook.NhaXuatBan,
      NgayNhap: duplicateBook.NgayNhap,
      TriGia: duplicateBook.TriGia,
      TacGiaList: duplicateBook.TacGiaList || [],
      AnhBia: duplicateBook.AnhBia || undefined,
      MaNganh: duplicateBook.MaNganh || undefined,
      NgonNgu: duplicateBook.NgonNgu,
      NguonTaiLieu: duplicateBook.NguonTaiLieu,
      ChuDe: duplicateBook.ChuDe || undefined,
      MoTa: duplicateBook.MoTa || undefined,
      NoiBat: duplicateBook.NoiBat,
      MaKeSach: duplicateBook.MaKeSach || undefined,
      SoLuong: totalQuantity,
    };
    setSaving(true);
    try {
      await persist(existingPayload, duplicateBook, "add-quantity");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể thêm số lượng vào đầu sách cũ.");
    } finally {
      setSaving(false);
    }
  }

  async function addAsNewBook() {
    if (!pendingPayload) return;
    setSaving(true);
    try {
      await persist(pendingPayload, null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể tạo đầu sách mới.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Cập nhật sách ${editing.MaSach}` : "Tiếp nhận sách mới"}
      description={
        thamSo
          ? `Chỉ tiếp nhận sách xuất bản trong vòng ${thamSo.KhoangCachNamXuatBan} năm so với năm nhập.`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <datalist id="book-publisher-suggestions">
          {suggestions.publishers.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <datalist id="book-author-suggestions">
          {suggestions.authors.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <datalist id="book-subject-suggestions">
          {suggestions.subjects.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <datalist id="book-language-suggestions">
          {suggestions.languages.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <datalist id="book-source-suggestions">
          {suggestions.sources.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <datalist id="book-category-suggestions">
          {(categories || [])
            .filter((category) => Boolean(category))
            .map((category, index) => (
              <option
                key={`${category.MaTheLoai || category.TenTheLoai || "category"}-${index}`}
                value={category.TenTheLoai || category.MaTheLoai || ""}
              />
            ))}
        </datalist>
        <datalist id="book-major-suggestions">
          {(majors || [])
            .filter((major) => Boolean(major))
            .map((major, index) => (
              <option
                key={`${major.MaNganh || major.TenNganh || "major"}-${index}`}
                value={major.TenNganh || major.MaNganh || ""}
              />
            ))}
        </datalist>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="sach-ten" required>
              Tên sách
            </FieldLabel>
            <TextInput
              id="sach-ten"
              required
              placeholder="VD: Thiết kế Hướng đối tượng & UML"
              value={form.tenSach}
              onChange={(e) => setField("tenSach", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="sach-anhbia">Ảnh đại diện sách</FieldLabel>
            <input
              id="sach-anhbia"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-blue-700"
              onChange={(event) =>
                setCoverFile(event.target.files?.[0] ?? null)
              }
            />
            <p className="mt-1 text-xs text-slate-500">
              JPEG, PNG, WebP hoặc GIF · tối đa 8 MB
            </p>
            {coverFile && coverPreviewUrl ? (
              <img
                src={coverPreviewUrl}
                alt="Xem trước ảnh đại diện sách"
                className="mt-3 h-36 w-24 rounded-md border border-slate-200 object-cover"
              />
            ) : form.anhBia ? (
              <img
                src={form.anhBia}
                alt="Ảnh đại diện sách hiện tại"
                className="mt-3 h-36 w-24 rounded-md border border-slate-200 object-cover"
              />
            ) : null}
          </div>
          <div>
            <FieldLabel htmlFor="sach-theloai" required>
              Thể loại
            </FieldLabel>
            <TextInput
              id="sach-theloai"
              list="book-category-suggestions"
              required
              placeholder="Gõ để tìm thể loại"
              value={form.theLoaiText}
              onChange={(e) => {
                const text = e.target.value;
                const normalized = text.trim().toLocaleLowerCase();
                const match = (categories || []).find((category) => {
                  const name = String(
                    category?.TenTheLoai || "",
                  ).toLocaleLowerCase();
                  const code = String(
                    category?.MaTheLoai || "",
                  ).toLocaleLowerCase();
                  return name === normalized || code === normalized;
                });
                setForm((prev) => ({
                  ...prev,
                  theLoaiText: text,
                  maTheLoai: match?.MaTheLoai || "",
                }));
              }}
            />
          </div>
          <div>
            <FieldLabel htmlFor="sach-nganh">Ngành học</FieldLabel>
            <TextInput
              id="sach-nganh"
              list="book-major-suggestions"
              placeholder="Gõ để tìm ngành học"
              value={form.nganhText}
              onChange={(e) => {
                const text = e.target.value;
                const normalized = text.trim().toLocaleLowerCase();
                const match = majors.find(
                  (major) =>
                    String(major.TenNganh || "").toLocaleLowerCase() ===
                      normalized ||
                    String(major.MaNganh || "").toLocaleLowerCase() ===
                      normalized,
                );
                setForm((prev) => ({
                  ...prev,
                  nganhText: text,
                  maNganh: match?.MaNganh || text.trim(),
                }));
              }}
            />
          </div>
          <div>
            <FieldLabel htmlFor="sach-nxb" required>
              Nhà xuất bản
            </FieldLabel>
            <TextInput
              id="sach-nxb"
              list="book-publisher-suggestions"
              required
              placeholder="Gõ hoặc chọn nhà xuất bản"
              value={form.nhaXuatBan}
              onChange={(e) => setField("nhaXuatBan", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="sach-tacgia" required>
              Tác giả (phân cách bằng dấu phẩy)
            </FieldLabel>
            <TextInput
              id="sach-tacgia"
              list="book-author-suggestions"
              required
              placeholder="Gõ tên tác giả; nhiều tác giả cách nhau bằng dấu phẩy"
              value={form.tacGiaRaw}
              onChange={(e) => setField("tacGiaRaw", e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="sach-namxb" required>
              Năm xuất bản
            </FieldLabel>
            <TextInput
              id="sach-namxb"
              type="number"
              required
              value={form.namXuatBan}
              onChange={(e) => setField("namXuatBan", e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="sach-copy-count" required>
              Số lượng sách còn
            </FieldLabel>
            <TextInput
              id="sach-copy-count"
              type="number"
              min={0}
              max={500}
              required
              value={form.soLuong}
              onChange={(e) => setField("soLuong", e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="sach-ngonngu">Ngôn ngữ</FieldLabel>
            <TextInput
              id="sach-ngonngu"
              list="book-language-suggestions"
              required
              value={form.ngonNgu}
              onChange={(e) => setField("ngonNgu", e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="sach-nguon">Nguồn tài liệu</FieldLabel>
            <TextInput
              id="sach-nguon"
              list="book-source-suggestions"
              required
              value={form.nguonTaiLieu}
              onChange={(e) => setField("nguonTaiLieu", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="sach-chude">Chủ đề</FieldLabel>
            <TextInput
              id="sach-chude"
              list="book-subject-suggestions"
              placeholder="Gõ hoặc chọn chủ đề"
              value={form.chuDe}
              onChange={(e) => setField("chuDe", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="sach-mota">Mô tả</FieldLabel>
            <textarea
              id="sach-mota"
              rows={3}
              value={form.moTa}
              onChange={(e) => setField("moTa", e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0054A6]"
              placeholder="Tóm tắt nội dung và đối tượng phù hợp của sách"
            />
          </div>
          <label className="sm:col-span-2 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.noiBat}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, noiBat: e.target.checked }))
              }
              className="rounded border-slate-300 text-[#0054A6] focus:ring-[#0054A6]"
            />
            Đưa sách vào danh sách học liệu nổi bật
          </label>
          <div>
            <FieldLabel htmlFor="sach-ngaynhap" required>
              Ngày nhập
            </FieldLabel>
            <TextInput
              id="sach-ngaynhap"
              type="date"
              required
              value={form.ngayNhap}
              onChange={(e) => setField("ngayNhap", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="sach-trigia" required>
              Trị giá (VNĐ)
            </FieldLabel>
            <TextInput
              id="sach-trigia"
              type="number"
              min={0}
              step={1000}
              required
              value={form.triGia}
              onChange={(e) => setField("triGia", e.target.value)}
            />
          </div>
        </div>

        {liveCheck ? (
          <div
            className={`rounded-lg px-3.5 py-2.5 text-xs border ${
              liveCheck.valid
                ? "bg-slate-50 border-slate-200 text-slate-700"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {liveCheck.valid
              ? `Hợp lệ · Khoảng cách NXB: ${Number(form.ngayNhap.slice(0, 4)) - Number(form.namXuatBan)} năm (tối đa ${thamSo?.KhoangCachNamXuatBan} năm).`
              : liveCheck.error}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Hủy bỏ
          </Button>
          <Button
            type="submit"
            disabled={saving || (liveCheck !== null && !liveCheck.valid)}
          >
            {uploadingCover
              ? "Đang tải ảnh..."
              : saving
                ? "Đang lưu..."
                : editing
                  ? "Lưu thay đổi"
                  : "Tiếp nhận sách"}
          </Button>
        </div>
      </form>
    </ModalDialog>
    <ModalDialog
      open={Boolean(duplicateBook && pendingPayload)}
      onOpenChange={(next) => {
        if (!next && !saving) {
          setDuplicateBook(null);
          setPendingPayload(null);
        }
      }}
      title="Đã có đầu sách trùng thông tin"
      description="Sách mới trùng tên, tác giả, thể loại, nhà xuất bản và năm xuất bản với một đầu sách đang có."
      maxWidthClass="max-w-lg"
    >
      {duplicateBook && pendingPayload && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">{duplicateBook.TenSach}</p>
            <p className="mt-1 text-xs">Mã sách: {duplicateBook.MaSach} · Số lượng hiện tại: {duplicateBook.SoLuong ?? 0}</p>
            <p className="mt-1 text-xs">Tác giả: {(duplicateBook.TacGiaList || []).join(", ")}</p>
            <p className="mt-1 text-xs">Thể loại: {duplicateBook.TenTheLoai || duplicateBook.MaTheLoai} · {duplicateBook.NhaXuatBan} · {duplicateBook.NamXuatBan}</p>
          </div>
          <p className="text-sm text-slate-600">Bạn có thể cộng thêm {pendingPayload.SoLuong ?? 1} quyển vào đầu sách này hoặc vẫn tạo một mã sách mới.</p>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            <Button variant="outline" disabled={saving} onClick={() => { setDuplicateBook(null); setPendingPayload(null); }}>Quay lại chỉnh sửa</Button>
            <Button variant="secondary" disabled={saving} onClick={() => void addAsNewBook()}>{saving ? "Đang lưu..." : "Vẫn tạo đầu sách mới"}</Button>
            <Button disabled={saving} onClick={() => void addToExistingBook()}>{saving ? "Đang lưu..." : "Thêm vào đầu sách cũ"}</Button>
          </div>
        </div>
      )}
    </ModalDialog>
    </>
  );
}
