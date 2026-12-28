import * as React from "react";
import { Newspaper } from "lucide-react";
import { portalService } from "../../services/portalService";
import type { TinHoatDong } from "../../types/portal";
import { PortalNewsSection } from "./PortalNewsSection";

export function PortalNewsPage() {
  const [news, setNews] = React.useState<TinHoatDong[]>(() =>
    portalService.listNews(),
  );
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    portalService
      .listNewsAsync()
      .then((rows) => {
        if (active) setNews(rows);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      <header className="rounded-2xl bg-gradient-to-r from-[#073b78] to-[#1267b1] px-6 py-7 text-white shadow-xs sm:px-8">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/15">
            <Newspaper className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-100">
              Cổng thông tin thư viện
            </p>
            <h1 className="mt-1 text-2xl font-bold">Tin tức &amp; Sự kiện</h1>
          </div>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-blue-50">
          Cập nhật hoạt động, thông báo học liệu và sự kiện tại Thư viện UIT.
        </p>
      </header>

      {loading && news.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải tin tức...
        </div>
      ) : news.length ? (
        <PortalNewsSection news={news} />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Chưa có tin tức nào.
        </div>
      )}
    </div>
  );
}
