import * as React from "react";
import {
  BarChart3,
  BookOpenCheck,
  BookCopy,
  Compass,
  CreditCard,
  CalendarClock,
  DatabaseBackup,
  DoorOpen,
  FileUp,
  GraduationCap,
  History,
  LayoutDashboard,
  Newspaper,
  PackagePlus,
  Phone,
  ShieldCheck,
  SlidersHorizontal,
  UserCircle2,
  Users,
} from "lucide-react";
import type { UserRole } from "../../../types/library";

export type NavPageId =
  | "dashboard"
  | "readers"
  | "card-renewals"
  | "reader-registrations"
  | "books"
  | "categories"
  | "circulation"
  | "loans"
  | "returns"
  | "acquisitions"
  | "service-requests"
  | "fines"
  | "reports"
  | "news"
  | "portal-contact"
  | "regulations"
  | "admin-guide"
  | "majors"
  | "user-info"
  | "accounts"
  | "audit"
  | "backup"
  | "data-import"
  | "reader-portal"
  | "reader-loans"
  | "reader-services"
  | "reader-about"
  | "account-profile"
  | "reader-account";

export interface NavItem {
  id: NavPageId;
  label: string;
  readerLabel?: string;
  section: string;
  roles: UserRole[];
  icon: React.ComponentType<{ className?: string }>;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Quản trị hệ thống",
  LIBRARIAN: "Thủ thư",
  READER: "Độc giả",
};

export const NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    label: "Trang chủ",
    section: "Tổng quan",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: LayoutDashboard,
  },
  {
    id: "reader-portal",
    label: "Thẻ độc giả",
    section: "Tổng quan",
    roles: ["READER"],
    icon: CreditCard,
  },
  {
    id: "reader-loans",
    label: "Mượn trả sách",
    section: "Dịch vụ",
    roles: ["READER"],
    icon: BookCopy,
  },
  {
    id: "reader-services",
    label: "Đặt phòng học nhóm",
    section: "Dịch vụ",
    roles: ["READER"],
    icon: DoorOpen,
  },
  {
    id: "reader-about",
    label: "Nội quy",
    section: "Tổng quan",
    roles: ["READER"],
    icon: Compass,
  },
  {
    id: "account-profile",
    label: "Thông tin cá nhân",
    section: "Tài khoản",
    roles: ["ADMIN", "LIBRARIAN", "READER"],
    icon: UserCircle2,
  },
  {
    id: "books",
    label: "Thông tin sách",
    readerLabel: "Tra cứu sách",
    section: "Học liệu",
    roles: ["ADMIN", "LIBRARIAN", "READER"],
    icon: BookCopy,
  },
  {
    id: "categories",
    label: "Thể loại sách",
    section: "Học liệu",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: BookOpenCheck,
  },
  {
    id: "data-import",
    label: "Nhập dữ liệu & ảnh",
    section: "Quản trị hệ thống",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: FileUp,
  },
  {
    id: "acquisitions",
    label: "Bổ sung & Mua sắm",
    section: "Dịch vụ",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: PackagePlus,
  },
  {
    id: "readers",
    label: "Thông tin độc giả",
    section: "Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: Users,
  },
  {
    id: "card-renewals",
    label: "Yêu cầu gia hạn thẻ",
    section: "Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: CalendarClock,
  },
  {
    id: "circulation",
    label: "Mượn / Trả sách",
    section: "Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: BookCopy,
  },
  {
    id: "service-requests",
    label: "Đặt phòng",
    section: "Dịch vụ",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: SlidersHorizontal,
  },
  {
    id: "fines",
    label: "Lập phiếu thu tiền phạt",
    section: "Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: CreditCard,
  },
  {
    id: "reports",
    label: "Lập báo cáo",
    section: "Thống kê",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: BarChart3,
  },
  {
    id: "news",
    label: "Tin tức",
    section: "Quản trị hệ thống",
    roles: ["ADMIN"],
    icon: Newspaper,
  },
  {
    id: "portal-contact",
    label: "Thông tin liên hệ",
    section: "Hệ thống",
    roles: ["ADMIN"],
    icon: Phone,
  },
  {
    id: "majors",
    label: "Quản lý ngành học",
    section: "Học liệu",
    roles: ["ADMIN"],
    icon: GraduationCap,
  },
  {
    id: "regulations",
    label: "Thay đổi quy định",
    section: "Quản trị hệ thống",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: SlidersHorizontal,
  },
  {
    id: "user-info",
    label: "Thông tin người dùng",
    section: "Hệ thống",
    roles: ["ADMIN"],
    icon: UserCircle2,
  },
  {
    id: "accounts",
    label: "Phân quyền",
    section: "Hệ thống",
    roles: ["ADMIN"],
    icon: ShieldCheck,
  },
  {
    id: "audit",
    label: "Nhật ký hoạt động",
    section: "Quản trị hệ thống",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: History,
  },
  {
    id: "backup",
    label: "Sao lưu & Khôi phục",
    section: "Hệ thống",
    roles: ["ADMIN"],
    icon: DatabaseBackup,
  },
  {
    id: "admin-guide",
    label: "Hướng dẫn sử dụng",
    section: "Tổng quan",
    roles: ["ADMIN"],
    icon: BookOpenCheck,
  },
];
