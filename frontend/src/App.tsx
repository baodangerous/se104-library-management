import * as React from "react";
import { Toaster, toast } from "sonner";
import { PublicPortalShell } from "./features/portal/PublicPortalShell";
import { LoginPage } from "./features/portal/LoginPage";
import { WorkspaceApp } from "./features/workspace/WorkspaceApp";
import { ConfirmDialog } from "./components/ui/dialog";
import { parseHashRoute, setHashRoute } from "./lib/hashRouter";
import { authService } from "./services/authService";
import { portalService } from "./services/portalService";
import type { AuthUser } from "./types/library";

export default function App() {
  const [initialSession] = React.useState(() => authService.restoreSession());
  const [user, setUser] = React.useState<AuthUser | null>(
    initialSession?.user ?? null,
  );
  const [mode, setMode] = React.useState<"portal" | "workspace">(() => {
    const parsed = parseHashRoute(
      typeof window !== "undefined" ? window.location.hash : "",
    );
    if (parsed.area === "workspace" && initialSession?.user) return "workspace";
    return initialSession?.mode ?? "portal";
  });
  const [portalDataVersion, setPortalDataVersion] = React.useState(0);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = React.useState(false);
  const [showLoginPage, setShowLoginPage] = React.useState(
    () =>
      parseHashRoute(typeof window !== "undefined" ? window.location.hash : "")
        .area === "login",
  );

  React.useEffect(() => {
    const syncRoute = () => {
      const route = parseHashRoute(window.location.hash);
      setShowLoginPage(route.area === "login");
      if (route.area !== "login") setMode(route.area);
    };
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);

  React.useEffect(() => {
    portalService
      .hydrateFromServer()
      .then(() => setPortalDataVersion((version) => version + 1))
      .catch((error: unknown) => {
        toast.error(
          error instanceof Error
            ? `Không thể tải dữ liệu từ máy chủ: ${error.message}`
            : "Không thể tải dữ liệu từ máy chủ.",
        );
      });
    if (!initialSession?.user) return;
    authService.verifySession().then((verified) => {
      if (!verified) {
        setUser(null);
        setMode("portal");
      } else {
        setUser(verified);
      }
    });
  }, [initialSession]);

  function updateMode(nextMode: "portal" | "workspace") {
    setMode(nextMode);
    if (user) {
      authService.saveMode(user.MaTaiKhoan, nextMode);
    }
    if (nextMode === "portal") {
      setHashRoute("");
    } else {
      setHashRoute(
        user?.VaiTro === "READER" ? "staff/reader-portal" : "staff/dashboard",
      );
    }
  }

  function handleLoginSuccess(loggedInUser: AuthUser) {
    setUser(loggedInUser);
    const bookId = new URLSearchParams(window.location.hash.split("?")[1]).get(
      "book",
    );
    if (bookId && loggedInUser.VaiTro === "READER") {
      setMode("portal");
      authService.saveMode(loggedInUser.MaTaiKhoan, "portal");
      setHashRoute("book/" + encodeURIComponent(bookId));
      return;
    }
    setMode("workspace");
    authService.saveMode(loggedInUser.MaTaiKhoan, "workspace");
    setHashRoute(
      loggedInUser.VaiTro === "READER"
        ? "staff/reader-portal"
        : "staff/dashboard",
    );
  }

  function handleLogout() {
    authService.logout();
    setHashRoute("");
    setUser(null);
    setMode("portal");
    toast.info("Đã đăng xuất khỏi không gian làm việc.");
  }

  React.useEffect(() => {
    const invalidate = () => {
      authService.logout();
      setUser(null);
      setHashRoute("login");
      toast.error("Phiên đăng nhập đã thay đổi. Vui lòng đăng nhập lại.");
    };
    window.addEventListener("session-invalid", invalidate);
    return () => window.removeEventListener("session-invalid", invalidate);
  }, []);

  React.useEffect(() => {
    const updateProfile = (event: Event) => {
      const detail = (event as CustomEvent<{ HoTen?: string }>).detail;
      if (detail?.HoTen) setUser(current => current ? { ...current, HoTen: detail.HoTen! } : current);
    };
    window.addEventListener('account-profile-updated', updateProfile);
    return () => window.removeEventListener('account-profile-updated', updateProfile);
  }, []);

  function confirmLogout() {
    setLogoutConfirmOpen(false);
    handleLogout();
  }

  return (
    <>
      <Toaster position="bottom-right" richColors closeButton />
      {showLoginPage ? (
        <LoginPage
          onLoginSuccess={handleLoginSuccess}
          onBack={() => setHashRoute("")}
        />
      ) : mode === "workspace" && user ? (
        <WorkspaceApp
          onCardIssued={(MaDocGia, hasActiveCard) =>
            setUser((current) =>
              current?.MaTaiKhoan === user.MaTaiKhoan
                ? { ...current, MaDocGia, hasActiveCard }
                : current,
            )
          }
          user={user}
          onBackToPortal={() => updateMode("portal")}
          onLogout={() => setLogoutConfirmOpen(true)}
        />
      ) : (
        <PublicPortalShell
          portalDataVersion={portalDataVersion}
          user={user}
          onLoginSuccess={handleLoginSuccess}
          onEnterWorkspace={() => updateMode("workspace")}
          onLogout={() => setLogoutConfirmOpen(true)}
        />
      )}
      <ConfirmDialog
        open={logoutConfirmOpen}
        onOpenChange={setLogoutConfirmOpen}
        title="Xác nhận đăng xuất"
        description={`Bạn có chắc muốn đăng xuất khỏi tài khoản${user?.HoTen ? ` ${user.HoTen}` : ""}?`}
        confirmLabel="Đăng xuất"
        cancelLabel="Ở lại"
        onConfirm={confirmLogout}
      />
    </>
  );
}
