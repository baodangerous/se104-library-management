import * as React from "react";
import {
  ArrowLeftRight,
  BarChart3,
  BookOpenCheck,
  BookCopy,
  BookDown,
  BookUp,
  ClipboardCheck,
  Compass,
  CreditCard,
  DatabaseBackup,
  DoorOpen,
  FileUp,
  GraduationCap,
  History,
  LayoutDashboard,
  Network,
  Newspaper,
  PackagePlus,
  Phone,
  SlidersHorizontal,
  UserCircle2,
  Users,
} from "lucide-react";
import type { UserRole } from "../../../types/library";

export type NavPageId =
  | "dashboard"
  | "readers"
  | "reader-registrations"
  | "books"
  | "categories"
  | "book-entry-options"
  | "knowledge-map"
  | "loans"
  | "returns"
  | "acquisitions"
  | "transfers"
  | "inventory"
  | "service-requests"
  | "fines"
  | "reports"
  | "news"
  | "portal-contact"
  | "regulations"
  | "admin-guide"
  | "majors"
  | "accounts"
  | "audit"
  | "backup"
  | "data-import"
  | "reader-portal"
  | "reader-services"
  | "reader-majors"
  | "reader-about";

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
    label: "Tổng quan",
    section: "",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: LayoutDashboard,
  },
  {
    id: "reader-portal",
    label: "Thẻ & Lịch sử mượn",
    section: "Cổng độc giả UIT",
    roles: ["READER"],
    icon: UserCircle2,
  },
  {
    id: "reader-services",
    label: "Đặt phòng & Yêu cầu",
    section: "Cổng độc giả UIT",
    roles: ["READER"],
    icon: DoorOpen,
  },
  {
    id: "reader-majors",
    label: "Giáo trình theo ngành",
    section: "Học liệu & Độc giả",
    roles: ["READER"],
    icon: GraduationCap,
  },
  {
    id: "reader-about",
    label: "Tin tức, Nội quy & CSDL",
    section: "Cổng độc giả UIT",
    roles: ["READER"],
    icon: Compass,
  },
  {
    id: "books",
    label: "Quản lý sách",
    readerLabel: "Tra cứu sách",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN", "READER"],
    icon: BookCopy,
  },
  {
    id: "categories",
    label: "Thể loại sách",
    section: "Học liệu & Độc giả",
    roles: ["LIBRARIAN"],
    icon: BookOpenCheck,
  },
  {
    id: "book-entry-options",
    label: "Danh mục gợi ý nhập sách",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: SlidersHorizontal,
  },
  {
    id: "data-import",
    label: "Nhập dữ liệu & ảnh",
    section: "Quản trị hệ thống",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: FileUp,
  },
  {
    id: "knowledge-map",
    label: "Bản đồ tri thức",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN", "READER"],
    icon: Network,
  },
  {
    id: "acquisitions",
    label: "Bổ sung & Mua sắm",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: PackagePlus,
  },
  {
    id: "transfers",
    label: "Điều chuyển chi nhánh",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: ArrowLeftRight,
  },
  {
    id: "inventory",
    label: "Kiểm kê & Thanh lý",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: ClipboardCheck,
  },
  {
    id: "readers",
    label: "Lập thẻ độc giả",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: Users,
  },
  {
    id: "reader-registrations",
    label: "Duyệt thẻ độc giả",
    section: "Học liệu & Độc giả",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: ClipboardCheck,
  },
  {
    id: "loans",
    label: "Cho mượn sách",
    section: "Dịch vụ",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: BookUp,
  },
  {
    id: "returns",
    label: "Nhận trả sách",
    section: "Dịch vụ",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: BookDown,
  },
  {
    id: "service-requests",
    label: "Yêu cầu & Đặt phòng",
    section: "Dịch vụ",
    roles: ["ADMIN", "LIBRARIAN"],
    icon: SlidersHorizontal,
  },
  {
    id: "fines",
    label: "Lập phiếu thu tiền phạt",
    section: "Dịch vụ",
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
    label: "Tin tức & Sự kiện",
    section: "Quản trị hệ thống",
    roles: ["ADMIN"],
    icon: Newspaper,
  },
  {
    id: "portal-contact",
    label: "Thông tin liên hệ",
    section: "Quản trị hệ thống",
    roles: ["ADMIN"],
    icon: Phone,
  },
  {
    id: "majors",
    label: "Quản lý ngành học",
    section: "Học liệu & Độc giả",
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
    id: "accounts",
    label: "Quản lý tài khoản",
    section: "Quản trị hệ thống",
    roles: ["ADMIN"],
    icon: UserCircle2,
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
    section: "Quản trị hệ thống",
    roles: ["ADMIN"],
    icon: DatabaseBackup,
  },
  {
    id: "admin-guide",
    label: "Hướng dẫn sử dụng",
    section: "",
    roles: ["ADMIN"],
    icon: BookOpenCheck,
  },
];
