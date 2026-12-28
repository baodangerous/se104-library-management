import { KeyRound, LogOut, X } from "lucide-react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { UitLogo } from "../../../components/ui/uit-logo";
import { cn } from "../../../lib/utils";
import type { AuthUser } from "../../../types/library";
import { type NavItem, type NavPageId } from "./navConfig";

interface SidebarProps {
  pendingCards: number;
  pendingRenewals: number;
  user: AuthUser;
  activePage: NavPageId;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  sections: { title: string; items: NavItem[] }[];
  onSelect: (id: NavPageId) => void;
  onCloseMobile: () => void;
}

export function Sidebar({
  pendingCards,
  pendingRenewals,
  user,
  activePage,
  collapsed,
  onToggleCollapsed,
  sections,
  onSelect,
  onCloseMobile,
}: SidebarProps) {
  return (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className={`h-16 ${collapsed ? 'px-2 justify-center' : 'px-5 justify-between'} flex items-center border-b border-slate-100 shrink-0`}>
        <div className={`flex items-center gap-2.5 ${collapsed ? 'justify-center' : 'min-w-0'}`}>
          <UitLogo className="w-8 h-8" />
          {!collapsed && <div className="min-w-0">
            <span className="block text-sm font-bold text-slate-900 tracking-tight truncate">
              Thư viện UIT
            </span>
            <span className="block text-[11px] text-slate-400 truncate">
              ĐHQG-HCM
            </span>
          </div>}
        </div>
        {!collapsed && <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Đóng thanh điều hướng"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>}
      </div>

      <nav
        aria-label="Điều hướng chính"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {sections.map((group) => (
          <div key={group.title}>
            {!collapsed && <p className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400">
              {group.title}
            </p>}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                const label =
                  user.VaiTro === "READER" && item.readerLabel
                    ? item.readerLabel
                    : item.label;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    aria-label={label}
                    title={collapsed ? label : undefined}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      `w-full flex items-center ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} py-2.5 rounded-lg text-[15px] font-medium transition-all duration-200 active:scale-[0.985] cursor-pointer text-left`,
                      isActive
                        ? "bg-gradient-to-r from-[#0054A6] to-[#0284C7] text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900",
                    )}
                  >
                    <Icon
                      className={cn(
                        "w-4 h-4 shrink-0",
                        isActive ? "text-white" : "text-slate-400",
                      )}
                    />
                    <span className={collapsed ? "sr-only" : "truncate"}>{label}</span>
                    {item.id === "readers" && pendingCards > 0 && (
                      <span
                        aria-label={`${pendingCards} hồ sơ chờ duyệt`}
                        className="ml-auto shrink-0 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white"
                      >
                        {pendingCards}
                      </span>
                    )}
                    {item.id === "card-renewals" && pendingRenewals > 0 && (
                      <span
                        aria-label={`${pendingRenewals} yêu cầu gia hạn đang chờ`}
                        className="ml-auto shrink-0 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white"
                      >
                        {pendingRenewals}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={`shrink-0 border-t border-slate-100 p-2 ${collapsed ? 'flex justify-center' : ''}`}>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
          title={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
          className={`flex min-h-10 items-center rounded-lg text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 ${collapsed ? 'w-10 justify-center' : 'w-full gap-2.5 px-3'}`}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {!collapsed && <span>Thu gọn thanh điều hướng</span>}
        </button>
      </div>

    </div>
  );
}
