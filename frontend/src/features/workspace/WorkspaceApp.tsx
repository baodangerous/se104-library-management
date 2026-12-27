import { canOpen, Permissions, useEffectiveGrants } from './permissions';
﻿import * as React from 'react';
import { toast } from 'sonner';
import type { AuthUser, Sach } from '../../types/library';
import { bookService } from '../../services/bookService';
import { UitLibBotWidget } from '../chatbot/UitLibBotWidget';
import type { ChatAction } from '../chatbot/types';
import { AboutPage } from '../portal/AboutPage';
import { BookDetailDrawer } from '../portal/BookDetailDrawer';
import { KnowledgeMapView } from '../portal/KnowledgeMapView';
import { MajorsCatalogPage } from '../portal/MajorsCatalogPage';
import { ServicesPage } from '../portal/ServicesPage';
import { AccountsPage } from './admin/AccountsPage';
import { AdminGuidePage } from './admin/AdminGuidePage';
import { AuditLogPage } from './admin/AuditLogPage';
import { BackupPage } from './admin/BackupPage';
import { DataImportPage } from './admin/DataImportPage';
import { NewsManagePage } from './admin/NewsManagePage';
import { PortalContactPage } from './admin/PortalContactPage';
import { MajorsManagePage } from './admin/MajorsManagePage';
import { ServiceRequestsManagePage } from './admin/ServiceRequestsManagePage';
import { AcquisitionsPage } from './acquisitions/AcquisitionsPage';
import { BooksPage } from './books/BooksPage';
import { BookEntryOptionsPage } from './books/BookEntryOptionsPage';
import { DashboardPage } from './dashboard/DashboardPage';
import { FinesPage } from './fines/FinesPage';
import { InventoryDisposalPage } from './inventory/InventoryDisposalPage';
import { AppShell } from './layout/AppShell';
import { parseHashRoute, setHashRoute } from '../../lib/hashRouter';
import { NAV_ITEMS, type NavPageId } from './layout/navConfig';
import { LoansPage } from './loans/LoansPage';
import { ReaderCatalogView } from './reader-portal/ReaderCatalogView';
import { authService } from '../../services/authService';
import { ReaderCardApplication } from './reader-portal/ReaderCardApplication';
import { ReaderPortalPage } from './reader-portal/ReaderPortalPage';
import { ReadersPage } from './readers/ReadersPage';
import { ReaderRegistrationsPage } from './readers/ReaderRegistrationsPage';
import { RegulationsPage } from './regulations/RegulationsPage';
import { CategoriesPage } from './regulations/CategoriesPage';
import { ReportsPage } from './reports/ReportsPage';
import { ReturnsPage } from './returns/ReturnsPage';
import { TransfersPage } from './transfers/TransfersPage';

function getWorkspacePage(role: AuthUser['VaiTro']): NavPageId {
  const route = parseHashRoute(window.location.hash);
  if (route.area === 'workspace' && NAV_ITEMS.some(i => i.id === route.page && i.roles.includes(role))) {
    return route.page;
  }
  return role === 'READER' ? 'reader-portal' : 'dashboard';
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
    getWorkspacePage(user.VaiTro)
  );
  const [pendingCards, setPendingCards] = React.useState(0);
  const { failed, grants } = useEffectiveGrants(user.MaTaiKhoan);
  const mayReview = grants?.includes('READER_MANAGE');
  const reviewingCards = activePage === 'reader-registrations';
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
    document.addEventListener('visibilitychange', refreshCount);
    window.addEventListener('focus', refreshCount);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshCount);
      window.removeEventListener('focus', refreshCount);
    };
  }, [mayReview, reviewingCards]);

  const [inspectedBook, setInspectedBook] = React.useState<Sach | null>(null);
  const [mapFocusBookId, setMapFocusBookId] = React.useState<string | null>(null);
  const [loadingCatalog, setLoadingCatalog] = React.useState(true);
  const [portalBooks, setPortalBooks] = React.useState<Sach[]>([]);

  React.useEffect(() => {
    if (user.VaiTro === 'READER' && portalBooks.length === 0) {
      bookService.listPublic().then(setPortalBooks)
        .catch(() => toast.error('Không tải được danh mục. Vui lòng thử lại.'))
        .finally(() => setLoadingCatalog(false));
    }
  }, [user.VaiTro, portalBooks.length]);

  React.useEffect(() => {
    const syncPage = () => {
      const route = parseHashRoute(window.location.hash);
      const page = getWorkspacePage(user.VaiTro);
      if (route.area === 'workspace' && route.page !== page) setHashRoute('staff/' + page);
      setActivePage(page);
    };
    syncPage();
    window.addEventListener('hashchange', syncPage);
    return () => window.removeEventListener('hashchange', syncPage);
  }, [user.MaTaiKhoan, user.VaiTro]);

  React.useEffect(() => {
    if (grants && !canOpen(activePage, grants)) {
      setHashRoute(user.VaiTro === 'READER' ? 'staff/reader-portal' : 'staff/dashboard');
      toast.error('Bạn chưa được cấp quyền mở trang này.');
    }
  }, [activePage, grants, user.VaiTro]);

  function handleNavigate(target: NavPageId) {
    const item = NAV_ITEMS.find((i) => i.id === target);
    if (!item || !item.roles.includes(user.VaiTro) || !canOpen(target, grants ?? [])) {
      toast.error('Bạn không có quyền truy cập chức năng này.');
      return;
    }
    setActivePage(target);
    setHashRoute('staff/' + target);
  }

  function handleOpenBookInMap(book: Sach) {
    setInspectedBook(null);
    setMapFocusBookId(book.MaSach);
    handleNavigate('knowledge-map');
  }

  function handleChatAction(action: ChatAction) {
    if (user.VaiTro === 'READER') {
      const pages: Record<string, NavPageId> = {
        services: 'reader-services', about: 'reader-about', majors: 'reader-majors', home: 'reader-portal',
      };
      if (pages[action.targetTab]) {
        handleNavigate(pages[action.targetTab]);
        return;
      }
    }
    if (action.targetTab === 'knowledge-map') {
      handleNavigate('knowledge-map');
      return;
    }
    if (action.targetTab === 'catalog') {
      handleNavigate('books');
      return;
    }
    onBackToPortal();
  }

  function renderPage() {
    const navMeta = NAV_ITEMS.find((i) => i.id === activePage);
    if (user.VaiTro === 'READER' && !user.MaDocGia &&
      (activePage === 'reader-portal' || !navMeta?.roles.includes(user.VaiTro))) {
      return <ReaderCardApplication onCardIssued={onCardIssued} />;
    }
    if (!navMeta || !navMeta.roles.includes(user.VaiTro)) {
      return user.VaiTro === 'READER' ? (
        <ReaderPortalPage onCardStatus={onCardIssued} canRenew={user.hasActiveCard}
          books={portalBooks}
          onSelectBook={setInspectedBook}
          onNavigate={handleNavigate}
        />
      ) : (
        <DashboardPage user={user} onNavigate={handleNavigate} />
      );
    }

    switch (activePage) {
      case 'dashboard':
        return <DashboardPage user={user} onNavigate={handleNavigate} />;
      case 'readers':
        return <ReadersPage />;
      case 'reader-registrations':
        return <ReaderRegistrationsPage onCountChange={setPendingCards} />;
      case 'books':
        return user.VaiTro === 'READER' ? (
          <ReaderCatalogView catalog={portalBooks} loading={loadingCatalog} onSelectBook={setInspectedBook} />
        ) : (
          <BooksPage userRole={user.VaiTro} />
        );
      case 'categories':
        return <CategoriesPage />;
      case 'book-entry-options':
        return <BookEntryOptionsPage role={user.VaiTro} />;
      case 'knowledge-map':
        return (
          <KnowledgeMapView
            initialBookId={mapFocusBookId}
            onOpenBookDetail={setInspectedBook}
          />
        );
      case 'loans':
        return <LoansPage />;
      case 'returns':
        return <ReturnsPage />;
      case 'acquisitions':
        return <AcquisitionsPage userRole={user.VaiTro} />;
      case 'transfers':
        return <TransfersPage userRole={user.VaiTro} />;
      case 'inventory':
        return <InventoryDisposalPage userRole={user.VaiTro} />;
      case 'service-requests':
        return <ServiceRequestsManagePage />;
      case 'fines':
        return <FinesPage userRole={user.VaiTro} />;
      case 'reports':
        return <ReportsPage />;
      case 'news':
        return <NewsManagePage />;
      case 'portal-contact':
        return <PortalContactPage />;
      case 'regulations':
        return <RegulationsPage />;
      case 'admin-guide':
        return <AdminGuidePage />;
      case 'majors':
        return <MajorsManagePage />;
      case 'accounts':
        return <AccountsPage currentRole={user.VaiTro} />;
      case 'audit':
        return <AuditLogPage />;
      case 'backup':
        return <BackupPage />;
      case 'data-import':
        return <DataImportPage />;
      case 'reader-portal':
        return (
          <ReaderPortalPage onCardStatus={onCardIssued} canRenew={user.hasActiveCard}
            books={portalBooks}
            onSelectBook={setInspectedBook}
            onNavigate={handleNavigate}
          />
        );
      case 'reader-services':
        return <ServicesPage user={user} />;
      case 'reader-majors':
        return (
          <MajorsCatalogPage
            books={portalBooks}
            onSelectBook={setInspectedBook}
            onExploreMajorInMap={() => handleNavigate('knowledge-map')}
          />
        );
      case 'reader-about':
        return <AboutPage books={portalBooks} />;
      default:
        return <DashboardPage user={user} onNavigate={handleNavigate} />;
    }
  }

  if (failed) return <div className="p-6">Không tải được quyền truy cập. <button className="underline" onClick={() => window.location.reload()}>Thử lại</button></div>;
  if (!grants || !canOpen(activePage, grants)) return <div className="p-6">Đang kiểm tra quyền truy cập…</div>;

  return (
    <Permissions.Provider value={grants}>
      <AppShell key={user.MaTaiKhoan + ':' + grants.join(',')}
        pendingCards={mayReview ? pendingCards : 0}
        user={user}
        activePage={activePage}
        onNavigate={handleNavigate}
        onBackToPortal={onBackToPortal}
        onLogout={onLogout}
      >
        {renderPage()}
      </AppShell>

      <BookDetailDrawer
        book={inspectedBook}
        user={user}
        onClose={() => setInspectedBook(null)}
        onOpenKnowledgeMap={handleOpenBookInMap}
      />

      {user.VaiTro === 'READER' && <UitLibBotWidget
        onInspectBook={setInspectedBook}
        onOpenKnowledgeMap={handleOpenBookInMap}
        onExecuteAction={handleChatAction}
      />}
    </Permissions.Provider>
  );
}

