import * as React from "react";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  DoorOpen,
  GraduationCap,
  MapPin,
  Users,
} from "lucide-react";
import { LiveLibraryHours } from "../../components/ui/live-library-hours";
import { portalService } from "../../services/portalService";
import type { Sach } from "../../types/library";
import { AboutOrgAndStats } from "./AboutOrgAndStats";
import { PortalFaqSection } from "./PortalFaqSection";
import { PortalNewsSection } from "./PortalNewsSection";
import { MajorsCatalogPage } from "./MajorsCatalogPage";

interface AboutPageProps {
  books: Sach[];
  onSelectBook?: (book: Sach) => void;
}

export function AboutPage({
  books,
  onSelectBook,
  showNews = true,
  showLibraryStats = true,
  showDigitalResources = true,
  showMajors = false,
  rulesOnly = false,
}: AboutPageProps & {
  showNews?: boolean;
  showLibraryStats?: boolean;
  showDigitalResources?: boolean;
  showMajors?: boolean;
  rulesOnly?: boolean;
}) {
  const [readerCount, setReaderCount] = React.useState(0);
  const [roomCount, setRoomCount] = React.useState(0);
  const majors = React.useMemo(() => portalService.listMajors(), []);
  const portalConfig = React.useMemo(() => portalService.getConfig(), []);
  const aboutContent = {
    eyebrow: 'Welcome to UIT',
    title: 'Thư viện UIT',
    description: 'Như thấu kính phóng đại giúp nhìn rõ từng chi tiết tri thức, Thư viện UIT kết nối sinh viên với không gian đọc hiện đại, phòng thảo luận nhóm tiện nghi và hệ thống học liệu chuyên sâu về Công nghệ Thông tin, Trí tuệ Nhân tạo, An toàn Thông tin và Thiết kế Vi mạch.',
    quote: 'Từ khuôn viên xanh UIT đến kho tàng tri thức mở - mỗi lần tra cứu là một góc nhìn mới.',
    bannerImageUrl: '/resources/library/welcome-uit-lens.jpg',
    ...portalConfig.aboutPage,
  };
  const [news, setNews] = React.useState(() =>
    showNews ? portalService.listNews() : [],
  );
  const todayLabel = React.useMemo(() => {
    const vietnamNow = new Date(
      new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }),
    );
    return ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][
      vietnamNow.getDay()
    ];
  }, []);

  React.useEffect(() => {
    if (!showNews) return;
    portalService
      .listNewsAsync()
      .then((rows) => {
        if (rows.length > 0) setNews(rows);
      })
      .catch(() => {});
  }, [showNews]);

  React.useEffect(() => {
    portalService
      .getPublicStats()
      .then((stats) => {
        setReaderCount(stats.readerCount);
        setRoomCount(stats.roomCount);
      })
      .catch(() => {
        setReaderCount(0);
        setRoomCount(0);
      });
  }, []);

  const availableBooks = books.filter((b) => b.TinhTrang === "Có sẵn").length;

  if (rulesOnly) {
    return (
      <div className="space-y-0">
        <header className="bg-gradient-to-r from-[#073b78] to-[#1267b1] px-6 py-7 text-white shadow-xs sm:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-100">
            Dành cho bạn đọc
          </p>
          <h1 className="mt-2 text-2xl font-bold">Nội quy thư viện</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-blue-50">
            Các quy định khi sử dụng không gian đọc, mượn tài liệu và dịch vụ
            thư viện. Vui lòng đọc trước khi sử dụng.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="border-y border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-7">
            <h2 className="text-base font-bold text-slate-900">
              Quy định sử dụng thư viện
            </h2>
            <ol className="mt-4 space-y-3">
              {portalConfig.noiQuyThuVien.map((rule, index) => (
                <li
                  key={`${index}-${rule}`}
                  className="flex gap-3 rounded-xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0054A6]/10 text-xs font-bold text-[#0054A6]">
                    {index + 1}
                  </span>
                  <span className="pt-0.5">{rule}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="border-y border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-5">
            <div className="flex items-center gap-2 text-[#0054A6]">
              <Clock className="h-5 w-5" />
              <h2 className="text-base font-bold text-slate-900">
                Giờ phục vụ
              </h2>
            </div>
            <LiveLibraryHours
              variant="card"
              schedule={portalConfig.gioMoCuaTuan}
            />
            <div className="mt-3 divide-y divide-slate-100">
              {portalConfig.gioMoCuaChiTiet.map((row) => (
                <div
                  key={row.thu}
                  className="flex items-start justify-between gap-3 py-3 text-sm"
                >
                  <span className="font-medium text-slate-700">{row.thu}</span>
                  <span className="text-right font-semibold text-[#0054A6]">
                    {row.gio}
                    {row.ghiChu ? (
                      <span className="block text-xs font-normal text-slate-500">
                        {row.ghiChu}
                      </span>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-start gap-2 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0054A6]" />
              <span>{portalConfig.diaChi}</span>
            </div>
          </section>
        </div>

        <PortalFaqSection showDigitalResources={false} />
      </div>
    );
  }

  return (
    <div className="space-y-0">
      <figure className="group relative w-full overflow-hidden border-y border-slate-200 bg-slate-900 shadow-sm">
        <div className="relative min-h-[340px] aspect-[21/8] max-h-[36rem] overflow-hidden sm:min-h-[400px]">
          <img
            src={aboutContent.bannerImageUrl}
            alt="Kính lúp Welcome to UIT — Biểu tượng tra cứu và khám phá tri thức"
            className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.02]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-900/55 to-slate-900/10"
          />
          <figcaption className="absolute inset-0 flex items-center text-white">
            <div className="mx-auto w-full max-w-[1560px] px-6 py-10 sm:px-10 xl:px-12">
              <div className="max-w-3xl space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                  {aboutContent.eyebrow}
                </span>
                <h1 className="text-2xl font-bold leading-tight sm:text-4xl lg:text-5xl">
                  {aboutContent.title}
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-white/90 sm:text-base">
                  {aboutContent.description}
                </p>
                <p className="text-xs italic text-white/75 sm:text-sm">
                  “{aboutContent.quote}”
                </p>
              </div>
            </div>
          </figcaption>
        </div>
      </figure>

      {/* Public Live Statistics */}
      <section className="bg-white border-y border-slate-200">
        <div className="mx-auto w-full max-w-[1560px] px-4 py-7 sm:px-6 sm:py-9 xl:px-9 2xl:px-12">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#1556d6]">Con số thư viện</p>
              <h2 className="mt-1 text-xl font-bold text-[#0a1f4d] sm:text-2xl">Không gian học tập và tri thức</h2>
            </div>
            <span className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-flex">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              Cập nhật trực tiếp
            </span>
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
          <StatTile
            icon={BookOpen}
            label="Đầu sách lưu thông"
            value={`${availableBooks.toLocaleString('vi-VN')} / ${books.length.toLocaleString('vi-VN')}`}
            sub="Sẵn sàng tại kho mở"
            tone="blue"
          />
          <StatTile
            icon={GraduationCap}
            label="Ngành đào tạo liên kết"
            value={majors.length.toLocaleString('vi-VN')}
            sub="Chương trình ĐH & Sau ĐH"
            tone="cyan"
          />
          <StatTile
            icon={DoorOpen}
            label="Phòng học nhóm"
            value={roomCount.toLocaleString('vi-VN')}
            sub="Đặt lịch trực tuyến tầng 2"
            tone="amber"
          />
          <StatTile
            icon={Users}
            label="Độc giả đang hoạt động"
            value={readerCount.toLocaleString('vi-VN')}
            sub="Sinh viên & Giảng viên UIT"
            tone="green"
          />
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-0">
        {/* Lịch phục vụ */}
        <div className="bg-white border-y border-slate-200 p-6 shadow-xs space-y-4">
          <div className="mx-auto w-full max-w-[1560px] px-0 sm:px-2 xl:px-3 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a3975] to-[#1556d6] text-white shadow-sm">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1556d6]">Kế hoạch trong tuần</p>
                <h2 className="text-lg font-bold text-slate-900">Giờ phục vụ bạn đọc</h2>
              </div>
            </div>

            <LiveLibraryHours
              variant="card"
              schedule={portalConfig.gioMoCuaTuan}
            />

            <div className="space-y-2">
              {portalConfig.gioMoCuaChiTiet.map((row) => (
                <div
                  key={row.thu}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${row.thu === todayLabel ? 'border-[#1556d6]/35 bg-gradient-to-r from-[#eff6ff] to-white shadow-xs' : 'border-slate-100 bg-slate-50/60'}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${row.thu === todayLabel ? 'bg-[#1556d6] ring-4 ring-blue-100' : 'bg-slate-300'}`} />
                    <div>
                      <span className="font-bold text-slate-800">{row.thu}</span>
                      {row.thu === todayLabel ? <span className="ml-2 rounded-full bg-[#1556d6]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1556d6]">Hôm nay</span> : null}
                      {row.ghiChu ? <p className="mt-0.5 text-xs text-slate-500">{row.ghiChu}</p> : null}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-lg px-3 py-1.5 text-right text-xs font-bold sm:text-sm ${row.gio === 'Nghỉ phục vụ' ? 'bg-slate-200/70 text-slate-500' : 'bg-white text-[#0a3975] shadow-xs ring-1 ring-slate-200/80'}`}>
                    {row.gio}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#0054A6] shrink-0 mt-0.5" />
              <span>{portalConfig.diaChi}</span>
            </div>
          </div>
        </div>

        {/* Nội quy thư viện + Hình ảnh thực tế tầng 2 */}
        <div className="bg-white border-y border-slate-200 p-6 shadow-xs space-y-5">
          <div className="mx-auto w-full max-w-[1560px] px-0 sm:px-2 xl:px-3 space-y-5">
            <div className="space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Nội quy phòng đọc &amp; mượn tài liệu
              </h2>
              <ul className="space-y-3">
                {portalConfig.noiQuyThuVien.map((rule) => (
                  <li
                    key={rule}
                    className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#0054A6] shrink-0 mt-1" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Không gian thực tế &amp; văn hóa đọc tại Tầng 2
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <figure className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                  <div className="aspect-[3/2] overflow-hidden">
                    <img
                      src="/resources/library/floor2-study-window.jpg"
                      alt="Giữ trật tự và xếp ghế gọn gàng tại khu đọc tầng 2"
                      className="w-full h-full object-cover object-[center_25%]"
                    />
                  </div>
                  <figcaption className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
                    Giữ trật tự &amp; xếp ghế gọn tại khu đọc yên tĩnh
                  </figcaption>
                </figure>
                <figure className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                  <div className="aspect-[3/2] overflow-hidden">
                    <img
                      src="/resources/library/floor2-shelf-read.jpg"
                      alt="Đọc và bảo quản sách nguyên vẹn tại kệ"
                      className="w-full h-full object-cover object-[center_20%]"
                    />
                  </div>
                  <figcaption className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
                    Tra cứu &amp; bảo quản nguyên vẹn giáo trình
                  </figcaption>
                </figure>
                <figure className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                  <div className="aspect-[3/2] overflow-hidden">
                    <img
                      src="/resources/library/floor2-shelf-pick.jpg"
                      alt="Lấy sách nhẹ nhàng trên giá sách tầng 2"
                      className="w-full h-full object-cover object-[center_20%]"
                    />
                  </div>
                  <figcaption className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
                    Kho mở đa ngành phục vụ mượn đọc trực tiếp
                  </figcaption>
                </figure>
                <figure className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                  <div className="aspect-[3/2] overflow-hidden">
                    <img
                      src="/resources/library/floor2-english-shelf.jpg"
                      alt="Khu vực sách ngoại văn tại tầng 2"
                      className="w-full h-full object-cover object-[center_20%]"
                    />
                  </div>
                  <figcaption className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
                    Tài liệu ngoại văn &amp; tham khảo chuyên sâu
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showLibraryStats && <AboutOrgAndStats />}

      {showMajors && (
        <section
          id="about-majors"
          className="scroll-mt-20 border-y border-slate-200 bg-slate-50/70 px-4 py-8 sm:px-6 xl:px-9 2xl:px-12"
        >
          <div className="mx-auto w-full max-w-[1560px]">
            <MajorsCatalogPage
              books={books}
              onSelectBook={onSelectBook ?? (() => undefined)}
            />
          </div>
        </section>
      )}

      {showNews && <PortalNewsSection news={news} />}

      <PortalFaqSection showDigitalResources={showDigitalResources} />
    </div>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
  tone: 'blue' | 'cyan' | 'amber' | 'green';
}) {
  const tones = {
    blue: 'bg-blue-50 text-blue-700 ring-blue-100',
    cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-100',
    amber: 'bg-amber-50 text-amber-700 ring-amber-100',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  };
  return (
    <div className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-slate-50/80 sm:px-5">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 transition-transform group-hover:scale-105 ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-slate-800">{label}</p>
        <p className="mt-0.5 text-xs text-slate-500">{sub}</p>
      </div>
      <p className="shrink-0 text-2xl font-extrabold tabular-nums tracking-tight text-[#0a3975] sm:text-3xl">{value}</p>
    </div>
  );
}
