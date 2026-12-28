import { ArrowRight, BookOpen } from 'lucide-react';
import type { Sach } from '../../types/library';

export function BooksShowcaseBanner({ books, onSelect, onViewAll }: { books: Sach[]; onSelect: (book: Sach) => void; onViewAll: () => void }) {
  const picks = books.filter((book) => book.NoiBat).slice(0, 3);
  const displayed = (picks.length ? picks : books).slice(0, 3);
  if (!displayed.length) return null;
  return <section className="portal-fade-up portal-delay-1 relative overflow-hidden border-y border-white/10 bg-gradient-to-br from-[#071b43] via-[#0a3975] to-[#1556d6] px-6 py-7 text-white shadow-lg sm:px-9 sm:py-9">
    <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full bg-sky-300/15 blur-3xl" />
    <div className="relative mx-auto grid w-full max-w-[1560px] items-center gap-7 px-4 sm:px-6 xl:px-9 2xl:px-12 lg:grid-cols-[1.1fr_.9fr]">
      <div className="max-w-xl">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-sky-100"><BookOpen className="h-4 w-4"/>Gợi ý từ thư viện UIT</span>
        <h2 className="mt-4 text-2xl font-bold leading-tight sm:text-3xl">Khám phá những cuốn sách nổi bật</h2>
        <p className="mt-2 max-w-lg text-sm leading-6 text-blue-100">Giáo trình và tài liệu được chọn từ kho học liệu, sẵn sàng để bạn xem thông tin chi tiết.</p>
        <button type="button" onClick={onViewAll} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#064b93] transition hover:bg-blue-50">Khám phá danh mục <ArrowRight className="h-4 w-4"/></button>
      </div>
      <div className="flex min-h-48 items-center justify-center gap-3 sm:gap-5">
        {displayed.map((book, index) => <button key={`${book.MaSach || book.TenSach}-${index}`} type="button" onClick={() => onSelect(book)} aria-label={`Xem sách ${book.TenSach}`} style={{ animationDelay: `${index * 70}ms` }} className={`portal-card-enter group relative h-40 w-28 overflow-hidden rounded-lg border border-white/25 bg-white/10 shadow-xl transition hover:-translate-y-2 hover:rotate-0 active:scale-[0.98] sm:h-48 sm:w-36 ${index === 1 ? 'z-10 -rotate-2 sm:-translate-y-2' : index === 0 ? '-rotate-6' : 'rotate-6'}`}>
          {book.AnhBia ? <img src={book.AnhBia} alt={book.TenSach} loading="lazy" className="h-full w-full object-cover"/> : <div className="flex h-full items-end bg-gradient-to-br from-sky-400/60 via-blue-700 to-indigo-950 p-3 text-left"><span className="line-clamp-5 text-xs font-bold leading-5 text-white">{book.TenSach}</span></div>}
          <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent px-2 pb-2 pt-8 text-left text-[10px] font-semibold leading-tight text-white"><span className="block line-clamp-2">{book.TenSach}</span><span className="mt-1 block text-[9px] font-medium text-emerald-200">{book.SoLuong != null ? `Còn ${book.SoLuong} quyển` : book.TinhTrang || 'Chưa rõ số lượng'}</span></span>
        </button>)}
      </div>
    </div>
  </section>;
}
