import { canRoleOpen, Permissions, useEffectiveGrants } from "./permissions";
import * as React from "react";
import { toast } from "sonner";
import type { AuthUser, Sach } from "../../types/library";
import { bookService } from "../../services/bookService";
import { UitLibBotWidget } from "../chatbot/UitLibBotWidget";
import type { ChatAction } from "../chatbot/types";
import { AboutPage } from "../portal/AboutPage";
import { BookDetailDrawer } from "../portal/BookDetailDrawer";
import { ServicesPage } from "../portal/ServicesPage";
import { AccountsPage } from "./admin/AccountsPage";
import { AdminGuidePage } from "./admin/AdminGuidePage";
import { AuditLogPage } from "./admin/AuditLogPage";
import { BackupPage } from "./admin/BackupPage";
import { NewsManagePage } from "./admin/NewsManagePage";
import { PortalContactPage } from "./admin/PortalContactPage";
import { MajorsManagePage } from "./admin/MajorsManagePage";
import { ServiceRequestsManagePage } from "./admin/ServiceRequestsManagePage";
import { BooksPage } from "./books/BooksPage";
import { DashboardPage } from "./dashboard/DashboardPage";
import { FinesPage } from "./fines/FinesPage";
import { AppShell } from "./layout/AppShell";
import { parseHashRoute, setHashRoute } from "../../lib/hashRouter";
import { NAV_ITEMS, type NavPageId } from "./layout/navConfig";
import {
  CirculationPage,
  type CirculationMode,
} from "./circulation/CirculationPage";
import { ReaderCatalogView } from "./reader-portal/ReaderCatalogView";
import { authService } from "../../services/authService";
import { operationalService } from "../../services/operationalService";
import { ReaderCardApplication } from "./reader-portal/ReaderCardApplication";
import { ReaderPortalPage } from "./reader-portal/ReaderPortalPage";
import { ReaderLoansPage } from "./reader-portal/ReaderLoansPage";
import { ReaderAccountPage } from "./reader-portal/ReaderAccountPage";
import { ReadersPage } from "./readers/ReadersPage";
import { CardRenewalsPage } from "./readers/CardRenewalsPage";
import { RegulationsPage } from "./regulations/RegulationsPage";
import { CategoriesPage } from "./regulations/CategoriesPage";
import { ReportsPage } from "./reports/ReportsPage";

function getWorkspacePage(role: AuthUser["VaiTro"]): NavPageId {
  const route = parseHashRoute(window.location.hash);
  const requestedPage =
    route.area === "workspace" && route.page === "reader-registrations"
      ? "readers"
      : route.area === "workspace"
        ? route.page
        : null;
  if (
    requestedPage &&
    NAV_ITEMS.some((i) => i.id === requestedPage && i.roles.includes(role))
  ) {
    return requestedPage;
  }
  return role === "READER" ? "reader-portal" : "dashboard";
}

interface WorkspaceAppProps {
  onCardIssued: (id: string, active: boolean) => void;
  user: AuthUser;
  onBackToPortal: () => void;
  onLogout: () => void;
}

export function WorkspaceApp({
  onCardIssued,
  user,
  onBackToPortal,
  onLogout,
}: WorkspaceAppProps) {
  const [activePage, setActivePage] = React.useState<NavPageId>(() =>
    getWorkspacePage(user.VaiTro),
  );
  const [circulationMode, setCirculationMode] = React.useState<CirculationMode>(
    () => {
      const route = parseHashRoute(window.location.hash);
      return route.area === "workspace" && route.circulationMode === "return"
        ? "return"
        : "borrow";
    },
  );
  const [pendingCards, setPendingCards] = React.useState(0);
  const [pendingRenewals, setPendingRenewals] = React.useState(0);
  const { failed, grants } = useEffectiveGrants(user.MaTaiKhoan);
  const mayReview = grants?.includes("READER_MANAGE");
  const reviewingCards = activePage === "readers";
  React.useEffect(() => {
    if (!mayReview || reviewingCards) return;
    let active = true;
    let loading = false;
    async function refreshCount() {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const count = await authService.pendingCardCount();
        if (active) setPendingCards(count);
      } catch {
        // Keep the last known count until the next refresh.
      } finally {
        loading = false;
      }
    }
    void refreshCount();
    const timer = window.setInterval(refreshCount, 30000);
    document.addEventListener("visibilitychange", refreshCount);
    window.addEventListener("focus", refreshCount);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshCount);
      window.removeEventListener("focus", refreshCount);
    };
  }, [mayReview, reviewingCards]);

  React.useEffect(() => {
    if (!mayReview) return;
    let active = true;
    async function refreshRenewals() {
      if (document.hidden) return;
      try {
        const items = await operationalService.cardQueue();
        if (active)
          setPendingRenewals(
            items.filter((item) => item.cardAction === "RENEW").length,
          );
      } catch {
        // Keep the last count until the next refresh.
      }
    }
    void refreshRenewals();
    const timer = window.setInterval(refreshRenewals, 30000);
    window.addEventListener("focus", refreshRenewals);
    document.addEventListener("visibilitychange", refreshRenewals);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshRenewals);
      document.removeEventListener("visibilitychange", refreshRenewals);
    };
  }, [mayReview]);

  const [inspectedBook, setInspectedBook] = React.useState<Sach | null>(null);
  const [loadingCatalog, setLoadingCatalog] = React.useState(true);
  const [portalBooks, setPortalBooks] = React.useState<Sach[]>([]);

  React.useEffect(() => {
    if (user.VaiTro === "READER" && portalBooks.length === 0) {
      bookService
        .listPublic()
        .then(setPortalBooks)
        .catch(() => toast.error("Không tải được danh mục. Vui lòng thử lại."))
        .finally(() => setLoadingCatalog(false));
    }
  }, [user.VaiTro, portalBooks.length]);

  React.useEffect(() => {
    const syncPage = () => {
      const route = parseHashRoute(window.location.hash);
      const page = getWorkspacePage(user.VaiTro);
      if (route.area === "workspace" && route.page !== page)
        setHashRoute("staff/" + page);
      if (
        route.area === "workspace" &&
        route.page === "circulation" &&
        route.circulationMode
      ) {
        setCirculationMode(route.circulationMode);
      }
      setActivePage(page);
    };
    syncPage();
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, [user.MaTaiKhoan, user.VaiTro]);

  React.useEffect(() => {
    if (grants && !canRoleOpen(user.VaiTro, activePage, grants)) {
      const isCustomRole = !["ADMIN", "LIBRARIAN", "READER"].includes(user.VaiTro);
      const fallback = isCustomRole
        ? NAV_ITEMS.find((item) => canRoleOpen(user.VaiTro, item.id, grants))?.id
        : user.VaiTro === "READER" ? "reader-portal" : "dashboard";
      if (fallback) {
        setActivePage(fallback);
        setHashRoute("staff/" + fallback);
      }
      toast.error("Bạn chưa được cấp quyền mở trang này.");
    }
  }, [activePage, grants, user.VaiTro]);

  function handleNavigate(target: NavPageId) {
    const normalizedTarget =
      target === "loans" || target === "returns" ? "circulation" : target;
    const item = NAV_ITEMS.find((i) => i.id === normalizedTarget);
    if (
      !item ||
      (!(item.roles.includes(user.VaiTro) || !["ADMIN", "LIBRARIAN", "READER"].includes(user.VaiTro))) ||
      !canRoleOpen(user.VaiTro, normalizedTarget, grants ?? [])
    ) {
      toast.error("Bạn không có quyền truy cập chức năng này.");
      return;
    }
    if (target === "loans" || target === "returns") {
      setCirculationMode(target === "returns" ? "return" : "borrow");
    }
    setActivePage(normalizedTarget);
    setHashRoute("staff/" + normalizedTarget);
  }

  function handleChatAction(action: ChatAction) {
    if (user.VaiTro === "READER") {
      const pages: Record<string, NavPageId> = {
        services: "reader-services",
        about: "reader-about",
        majors: "books",
        home: "reader-portal",
      };
      if (pages[action.targetTab]) {
        handleNavigate(pages[action.targetTab]);
        return;
      }
    }
    if (action.targetTab === "catalog") {
      handleNavigate("books");
      return;
    }
    onBackToPortal();
  }

  function renderPage() {
    const navMeta = NAV_ITEMS.find((i) => i.id === activePage);
    if (
      user.VaiTro === "READER" &&
      !user.MaDocGia &&
      (activePage === "reader-portal" ||
        activePage === "reader-loans" ||
      !(navMeta?.roles.includes(user.VaiTro) || !["ADMIN", "LIBRARIAN", "READER"].includes(user.VaiTro)))
    ) {
      return <ReaderCardApplication onCardIssued={onCardIssued} />;
    }
    if (!navMeta || !(navMeta.roles.includes(user.VaiTro) || !["ADMIN", "LIBRARIAN", "READER"].includes(user.VaiTro)) || !canRoleOpen(user.VaiTro, activePage, grants ?? [])) {
      return user.VaiTro === "READER" ? (
        <ReaderPortalPage
          onCardStatus={onCardIssued}
          books={portalBooks}
          onSelectBook={setInspectedBook}
          onNavigate={handleNavigate}
        />
      ) : (
        <DashboardPage user={user} onNavigate={handleNavigate} />
      );
    }

    switch (activePage) {
      case "dashboard":
        return <DashboardPage user={user} onNavigate={handleNavigate} />;
      case "readers":
        return <ReadersPage onPendingCountChange={setPendingCards} isAdmin={user.VaiTro === "ADMIN"} />;
      case "card-renewals":
        return <CardRenewalsPage />;
      case "books":
        return user.VaiTro === "READER" ? (
          <ReaderCatalogView
            catalog={portalBooks}
            loading={loadingCatalog}
            onSelectBook={setInspectedBook}
          />
        ) : (
          <BooksPage userRole={user.VaiTro} />
        );
      case "categories":
        return <CategoriesPage />;
      case "circulation":
        return <CirculationPage initialMode={circulationMode} />;
      case "service-requests":
        return <ServiceRequestsManagePage />;
      case "fines":
        return <FinesPage userRole={user.VaiTro} />;
      case "reports":
        return <ReportsPage />;
      case "news":
        return <NewsManagePage />;
      case "portal-contact":
        return <PortalContactPage />;
      case "regulations":
        return <RegulationsPage />;
      case "admin-guide":
        return <AdminGuidePage role={user.VaiTro} />;
      case "majors":
        return <MajorsManagePage />;
      case "accounts":
        return <AccountsPage currentRole={user.VaiTro} view="permissions" />;
      case "user-info":
        return <AccountsPage currentRole={user.VaiTro} view="users" />;
      case "audit":
        return <AuditLogPage />;
      case "backup":
        return <BackupPage />;
      case "reader-portal":
        return (
          <ReaderPortalPage
            onCardStatus={onCardIssued}
            books={portalBooks}
            onSelectBook={setInspectedBook}
            onNavigate={handleNavigate}
          />
        );
      case "reader-services":
        return <ServicesPage user={user} />;
      case "reader-loans":
        return <ReaderLoansPage />;
      case "reader-about":
        return (
          <AboutPage
            books={portalBooks}
            showNews={false}
            showLibraryStats={false}
            showDigitalResources={false}
            rulesOnly
          />
        );
      case "account-profile":
        return <ReaderAccountPage />;
      default:
        return <DashboardPage user={user} onNavigate={handleNavigate} />;
    }
  }

  if (failed)
    return (
      <div className="p-6">
        Không tải được quyền truy cập.{" "}
        <button className="underline" onClick={() => window.location.reload()}>
          Thử lại
        </button>
      </div>
    );
  if (!grants)
    return <div className="p-6">Đang kiểm tra quyền truy cập…</div>;
  if (!canRoleOpen(user.VaiTro, activePage, grants))
    return <div className="mx-auto mt-12 max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-amber-900"><h2 className="font-semibold">Tài khoản chưa được cấp quyền sử dụng</h2><p className="mt-2 text-sm">Vui lòng liên hệ quản trị viên để gán quyền cho vai trò {user.VaiTro}.</p><button type="button" className="mt-4 text-sm font-semibold underline" onClick={onBackToPortal}>Quay lại cổng thư viện</button></div>;

  return (
    <Permissions.Provider value={grants}>
      <AppShell
        key={user.MaTaiKhoan + ":" + grants.join(",")}
        pendingCards={mayReview ? pendingCards : 0}
        pendingRenewals={mayReview ? pendingRenewals : 0}
        user={user}
        activePage={activePage}
        onNavigate={handleNavigate}
        onBackToPortal={onBackToPortal}
        onLogout={onLogout}
      >
        <div key={activePage} className="ui-page-enter">
          {renderPage()}
        </div>
      </AppShell>

      <BookDetailDrawer
        book={inspectedBook}
        user={user}
        onClose={() => setInspectedBook(null)}
      />

      {user.VaiTro === "READER" && (
        <UitLibBotWidget
          onInspectBook={setInspectedBook}
          onExecuteAction={handleChatAction}
        />
      )}
    </Permissions.Provider>
  );
}
