import * as React from "react";
import { apiRequest } from "../../services/apiClient";
import type { NavPageId } from "./layout/navConfig";
import type { UserRole } from "../../types/library";

const pageGrants: Partial<Record<NavPageId, string[]>> = {
  readers: ["READER_MANAGE"],
  "card-renewals": ["READER_MANAGE"],
  "reader-registrations": ["READER_MANAGE"],
  books: ["CATALOG_VIEW", "CATALOG_EDIT"],
  categories: ["CATALOG_VIEW", "CATALOG_EDIT"],
  circulation: ["LOAN_CREATE", "RETURN_PROCESS"],
  loans: ["LOAN_CREATE"],
  returns: ["RETURN_PROCESS"],
  reports: ["LOAN_CREATE", "RETURN_PROCESS"],
  fines: ["FINANCE_COLLECT", "FINANCE_RECONCILE", "FINANCE_ADJUST_APPROVE"],
  accounts: ["ACCOUNT_MANAGE"],
  regulations: ["REGULATION_EDIT"],
  audit: ["AUDIT_VIEW"],
  backup: ["BACKUP_MANAGE"],
};

export function canOpen(page: NavPageId, grants: readonly string[]) {
  return pageGrants[page]?.some((code) => grants.includes(code)) ?? true;
}

export function canRoleOpen(role: UserRole, page: NavPageId, grants: readonly string[]) {
  if (role === "ADMIN" || role === "LIBRARIAN" || role === "READER") return canOpen(page, grants);
  const required = pageGrants[page];
  return Boolean(required?.some((code) => grants.includes(code)));
}

export const Permissions = React.createContext<readonly string[]>([]);
export const usePermissions = () => React.useContext(Permissions);

export function useEffectiveGrants(account: number) {
  const [state, setState] = React.useState<{
    account: number;
    grants: string[];
  }>();
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let version = 0;
    async function refresh() {
      const request = ++version;
      try {
        const result = await apiRequest<{ grants: string[] }>(
          "/ops/permissions/me",
          { cache: "no-store" },
        );
        if (request !== version) return;
        if (!Array.isArray(result.grants))
          throw new Error("Không nhận được danh sách quyền.");
        setState({ account, grants: result.grants });
        setFailed(false);
      } catch {
        if (request === version) setFailed(true);
      }
    }
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("permissions-changed", refresh);
    return () => {
      version++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("permissions-changed", refresh);
    };
  }, [account]);
  return {
    failed,
    grants: state?.account === account ? state.grants : undefined,
  };
}
