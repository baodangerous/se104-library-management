import { ArrowRight, BookOpen, GraduationCap } from 'lucide-react';
import { portalService } from '../../services/portalService';
import type { Sach, TheLoai } from '../../types/library';
import type { PortalTabId } from '../../types/portal';
import { FeaturedBooksCarousel } from './FeaturedBooksCarousel';
import { BooksShowcaseBanner } from './BooksShowcaseBanner';
import { HeroSearchSection, type HeroSearchQuery } from './HeroSearchSection';
import { PortalFaqSection } from './PortalFaqSection';

interface PortalHomePageProps {
  books: Sach[];
  categories: TheLoai[];
  onHeroSearch: (query: HeroSearchQuery) => void;
  onSelectBook: (book: Sach) => void;
  onSelectTheme?: (themeId: string) => void;
  onNavigateTab: (tab: PortalTabId) => void;
}

export function PortalHomePage({
  books,
  categories,
  onHeroSearch,
  onSelectBook,
  onNavigateTab,
}: PortalHomePageProps) {
  const majors = portalService.listMajors();
  const availableCount = books.filter((b) => b.TinhTrang === 'Có sẵn').length;
  const featuredBooks = books.filter((b) => b.NoiBat);
  const carouselBooks = featuredBooks.length >= 4 ? featuredBooks : books.slice(0, 8);

  return (
    <div className="space-y-0">
      <div className="space-y-4 bg-[#f4f7fc] pb-4">
      <HeroSearchSection
        categories={categories}
        totalBooks={books.length}
        availableBooks={availableCount}
        onSearch={onHeroSearch}
      />

      <BooksShowcaseBanner
        books={books}
        onSelect={onSelectBook}
        onViewAll={() => onNavigateTab('catalog')}
      />
      </div>

      {/* Block 1: Sách mới */}
      <FeaturedBooksCarousel
        books={carouselBooks}
        onSelectBook={onSelectBook}
        onViewAll={() => onNavigateTab('catalog')}
      />

      {/* Block 2: 12 Ngành học UIT (compact tiles) */}
      <section className="portal-fade-up portal-delay-3 bg-white border-y border-slate-200">
      <div className="mx-auto w-full max-w-[1560px] px-4 py-6 sm:px-6 xl:px-9 2xl:px-12 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0a2b86] text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0a1f4d]">12 Ngành đào tạo UIT</h2>
              <p className="text-xs font-normal text-slate-500">
                Chọn ngành để tra cứu nhanh giáo trình và tài liệu chuyên môn
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('majors')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1556d6] hover:underline shrink-0 cursor-pointer"
          >
            Xem chi tiết
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {majors.map((major, index) => {
            const count = books.filter((b) => b.MaNganh === major.MaNganh).length;
            const thumb = major.HinhAnh || portalService.getMajorImage(major.MaNganh);
            return (
              <button
                key={`${major.MaNganh || major.TenNganh || 'major'}-${index}`}
                type="button"
                style={{ animationDelay: `${Math.min(index, 7) * 35}ms` }}
                onClick={() =>
                  onHeroSearch({
                    q: '',
                    maTheLoai: 'ALL',
                    maNganh: major.MaNganh,
                    ngonNgu: 'ALL',
                    tinhTrang: 'ALL',
                  })
                }
                className="portal-card-enter text-left rounded-xl border border-slate-200 bg-white hover:border-[#1556d6]/50 hover:shadow-sm hover:-translate-y-1 active:scale-[0.99] transition-all cursor-pointer group overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[35/24] w-full overflow-hidden bg-slate-100">
                  <img
                    src={thumb}
                    alt={major.TenNganh}
                    loading="lazy"
                    className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#0a2b86]/90 text-white text-[11px] font-bold">
                    {major.MaNganh}
                  </span>
                </div>
                <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                  <p className="text-sm font-bold text-[#0a1f4d] group-hover:text-[#1556d6] line-clamp-2 leading-snug">
                    {major.TenNganh}
                  </p>
                  <p className="text-[11px] font-normal text-slate-500">
                    {count} đầu sách
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      </section>

      <PortalFaqSection />
    </div>
  );
}

