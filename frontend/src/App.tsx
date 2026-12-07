import * as React from "react";
import { Toaster, toast } from "sonner";
import { PublicPortalShell } from "./features/portal/PublicPortalShell";
import { WorkspaceApp } from "./features/workspace/WorkspaceApp";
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
    }
  }

  function handleLoginSuccess(loggedInUser: AuthUser) {
    setUser(loggedInUser);
    setMode("workspace");
    authService.saveMode(loggedInUser.MaTaiKhoan, "workspace");
  }

  function handleLogout() {
    authService.logout();
    setUser(null);
    setMode("portal");
    toast.info("Đã đăng xuất khỏi không gian làm việc.");
  }

  return (
    <>
      <Toaster position="bottom-right" richColors closeButton />
      {mode === "workspace" && user ? (
        <WorkspaceApp
          user={user}
          onBackToPortal={() => updateMode("portal")}
          onLogout={handleLogout}
        />
      ) : (
        <PublicPortalShell
          key={portalDataVersion}
          user={user}
          onLoginSuccess={handleLoginSuccess}
          onEnterWorkspace={() => updateMode("workspace")}
          onLogout={handleLogout}
        />
      )}
    </>
  );
}
