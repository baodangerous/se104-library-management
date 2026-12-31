import { usePermissions, canRoleOpen } from "../permissions";
import * as React from "react";
import { Bell, ChevronDown, Globe, KeyRound, LogOut, Menu, UserCircle2 } from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { AuthUser } from "../../../types/library";
import { operationalService } from "../../../services/operationalService";
import { ChangePasswordModal } from "../ChangePasswordModal";
import {
  NAV_ITEMS,
  ROLE_LABELS,
  type NavItem,
  type NavPageId,
} from "./navConfig";
import { Sidebar } from "./Sidebar";

interface AppShellProps {
  pendingCards: number;
  pendingRenewals: number;
  user: AuthUser;
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  onBackToPortal: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function AppShell({
  pendingCards,
  pendingRenewals,
  user,
  activePage,
  onNavigate,
  onBackToPortal,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [changePwOpen, setChangePwOpen] = React.useState(false);
  const [notificationOpen, setNotificationOpen] = React.useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = React.useState(false);
  const [readerNotifications, setReaderNotifications] = React.useState<Awaited<ReturnType<typeof operationalService.getNotifications>>>({ unreadCount: 0, items: [] });
  const notificationRef = React.useRef<HTMLDivElement>(null);
  const accountMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!notificationOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !notificationRef.current?.contains(event.target)) {
        setNotificationOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [notificationOpen]);

  React.useEffect(() => {
    if (!accountMenuOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
        setAccountMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountMenuOpen]);

  React.useEffect(() => {
    if (user.VaiTro !== 'READER') return;
    let active = true;
    const refresh = async () => {
      try {
        const next = await operationalService.getNotifications();
        if (active) setReaderNotifications(next);
      } catch {
        // Keep the last notification state until the next refresh.
      }
    };
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [user.VaiTro]);

  async function openReaderNotification(item: (typeof readerNotifications.items)[number]) {
    try {
      if (!item.DaDoc) {
        await operationalService.markNotificationRead(item.MaTB);
        setReaderNotifications(await operationalService.getNotifications());
      }
    } catch {
      // Navigation should still work if the read receipt cannot be saved.
    }
    const text = `${item.LoaiTB} ${item.TieuDe} ${item.NoiDung}`.toLocaleLowerCase('vi');
    const destination: NavPageId = /phòng|dat phong/.test(text)
      ? 'reader-services'
      : /mượn|trả|phạt|đặt trước|muon|tra|phat/.test(text)
        ? 'reader-loans'
        : 'reader-portal';
    setNotificationOpen(false);
    handleSelect(destination);
  }

  const grants = usePermissions();
  const visibleItems = React.useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) =>
          (item.roles.includes(user.VaiTro) || !["ADMIN", "LIBRARIAN", "READER"].includes(user.VaiTro)) &&
          canRoleOpen(user.VaiTro, item.id, grants),
      ),
    [user.VaiTro, grants],
  );

  const sections = React.useMemo(() => {
    const groups: { title: string; items: NavItem[] }[] = [];
    for (const item of visibleItems) {
      let grp = groups.find((g) => g.title === item.section);
      if (!grp) {
        grp = { title: item.section, items: [] };
        groups.push(grp);
      }
      grp.items.push(item);
    }
    return groups;
  }, [visibleItems]);

  const currentItem =
    visibleItems.find((i) => i.id === activePage) || visibleItems[0];
  const headerTitle =
    user.VaiTro === "READER" && currentItem?.readerLabel
      ? currentItem.readerLabel
      : currentItem?.label;

  function handleSelect(id: NavPageId) {
    onNavigate(id);
    setMobileMenuOpen(false);
  }

  return (
    <div className="relative min-h-screen bg-[#f4f7fc] flex">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden dark:hidden"
      >
        <div
          className="absolute -top-32 right-0 w-[680px] h-[420px] rounded-full opacity-45 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(58,134,255,0.14), rgba(0,84,166,0.04) 60%, transparent 75%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(#94a3b8 0.85px, transparent 0.85px)",
            backgroundSize: "26px 26px",
          }}
        />
      </div>
      <aside className={`hidden lg:block ${sidebarCollapsed ? 'w-20' : 'w-[272px] 2xl:w-[288px]'} shrink-0 fixed inset-y-0 left-0 z-30 no-print transition-[width] duration-200`}>
        <Sidebar
          pendingCards={pendingCards}
          pendingRenewals={pendingRenewals}
          user={user}
          activePage={activePage}
          sections={sections}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed(value => !value)}
          onSelect={handleSelect}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
      </aside>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="ui-slide-in-left fixed inset-y-0 left-0 z-10 w-[270px]">
            <Sidebar
              pendingCards={pendingCards}
              pendingRenewals={pendingRenewals}
              user={user}
              activePage={activePage}
              sections={sections}
              collapsed={sidebarCollapsed}
              onToggleCollapsed={() => setSidebarCollapsed(value => !value)}
              onSelect={handleSelect}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div className={`relative z-10 flex-1 ${sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-[272px] 2xl:pl-[288px]'} min-w-0 flex flex-col min-h-screen transition-[padding] duration-200`}>
        <header className="min-h-[68px] bg-white/90 backdrop-blur-xl border-b border-slate-200/80 px-4 sm:px-6 xl:px-9 2xl:px-12 flex items-center justify-between gap-4 sticky top-0 z-20 no-print shadow-[0_1px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở trình đơn điều hướng"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                Thư viện UIT
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {headerTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 text-xs text-slate-600">
            <Button
              variant="outline"
              size="sm"
              onClick={onBackToPortal}
              className="gap-1.5"
            >
              <Globe className="w-3.5 h-3.5 text-[#0054A6]" />
              <span className="hidden sm:inline">Cổng Thư viện</span>
            </Button>
            {(user.VaiTro === "READER" || visibleItems.some(item => item.id === "readers")) && (
              <div ref={notificationRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationOpen(open => !open)}
                  aria-expanded={notificationOpen}
                  aria-label={`Thông báo: ${user.VaiTro === 'READER' ? readerNotifications.unreadCount : pendingCards + pendingRenewals} mục chưa đọc hoặc chờ xử lý`}
                  title="Thông báo đang chờ xử lý"
                  className="relative flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-slate-700 hover:bg-slate-50"
                >
                  <Bell className="h-4 w-4" />
                  <span className="hidden sm:inline">Thông báo</span>
                  {(user.VaiTro === 'READER' ? readerNotifications.unreadCount : pendingCards + pendingRenewals) > 0 && <span className="rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{user.VaiTro === 'READER' ? readerNotifications.unreadCount : pendingCards + pendingRenewals}</span>}
                </button>
                {notificationOpen && <div className="ui-pop-in absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Thông báo</p>
                  {user.VaiTro === 'READER' ? <div className="max-h-[min(65vh,28rem)] overflow-y-auto">
                    {readerNotifications.items.length ? readerNotifications.items.map(item => <button key={item.MaTB} type="button" onClick={() => void openReaderNotification(item)} className={`w-full rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 ${item.DaDoc ? 'opacity-70' : 'bg-blue-50/70'}`}>
                      <span className="flex items-start gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.DaDoc ? 'bg-slate-300' : 'bg-blue-600'}`} /><span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-800">{item.TieuDe}</span><span className="mt-0.5 block line-clamp-2 text-xs text-slate-500">{item.NoiDung}</span><span className="mt-1 block text-[10px] text-slate-400">{item.ThoiGianGui}</span></span></span>
                    </button>) : <p className="px-3 py-4 text-sm text-slate-500">Bạn chưa có thông báo.</p>}
                  </div> : <>
                    {pendingRenewals > 0 && <button type="button" onClick={() => { setNotificationOpen(false); handleSelect("card-renewals"); }} className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50"><span className="block font-medium text-slate-800">Yêu cầu gia hạn thẻ</span><span className="mt-0.5 block text-xs text-slate-500">{pendingRenewals} yêu cầu cần xử lý</span></button>}
                    {pendingCards > 0 && <button type="button" onClick={() => { setNotificationOpen(false); handleSelect("readers"); }} className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50"><span className="block font-medium text-slate-800">Hồ sơ độc giả và cấp lại thẻ</span><span className="mt-0.5 block text-xs text-slate-500">{pendingCards} mục cần xử lý</span></button>}
                    {pendingCards + pendingRenewals === 0 && <p className="px-3 py-4 text-sm text-slate-500">Không có thông báo đang chờ.</p>}
                  </>}
                </div>}
              </div>
            )}
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationOpen(false);
                  setAccountMenuOpen(open => !open);
                }}
                aria-expanded={accountMenuOpen}
                aria-label={`Tài khoản: ${user.HoTen}, ${ROLE_LABELS[user.VaiTro] ?? user.VaiTro}`}
                className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:bg-slate-50"
              >
                <UserCircle2 className="h-5 w-5 shrink-0 text-[#0054A6]" />
                <span className="hidden min-w-0 sm:block">
                  <span className="block max-w-32 truncate text-xs font-semibold text-slate-800">{user.HoTen}</span>
                  <span className="block max-w-32 truncate text-[10px] text-slate-500">{ROLE_LABELS[user.VaiTro] ?? user.VaiTro}</span>
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>
              {accountMenuOpen && (
                <div className="ui-pop-in absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  <div className="border-b border-slate-100 px-3 py-2.5 sm:hidden">
                    <p className="truncate text-sm font-semibold text-slate-800">{user.HoTen}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{ROLE_LABELS[user.VaiTro] ?? user.VaiTro}</p>
                  </div>
                  <button type="button" onClick={() => { setAccountMenuOpen(false); handleSelect('account-profile'); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50">
                    <UserCircle2 className="h-4 w-4 text-slate-400" /> Thông tin cá nhân
                  </button>
                  <button type="button" onClick={() => { setAccountMenuOpen(false); setChangePwOpen(true); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50">
                    <KeyRound className="h-4 w-4 text-slate-400" /> Đổi mật khẩu
                  </button>
                  <button type="button" onClick={() => { setAccountMenuOpen(false); onLogout(); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-red-600 hover:bg-red-50">
                    <LogOut className="h-4 w-4" /> Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 xl:px-9 2xl:px-12 max-w-[1720px] w-full mx-auto">
          {children}
        </main>
      </div>

      <ChangePasswordModal
        open={changePwOpen}
        username={user.TenDangNhap}
        onOpenChange={setChangePwOpen}
      />
    </div>
  );
}
