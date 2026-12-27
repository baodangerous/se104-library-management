import * as React from 'react';
import { apiRequest } from '../../services/apiClient';
import type { NavPageId } from './layout/navConfig';

const pageGrants: Partial<Record<NavPageId, string[]>> = {
  readers: ['READER_MANAGE'],
  'reader-registrations': ['READER_MANAGE'],
  books: ['CATALOG_VIEW', 'CATALOG_EDIT'],
  categories: ['CATALOG_VIEW', 'CATALOG_EDIT'],
  'book-entry-options': ['CATALOG_EDIT'],
  'data-import': ['CATALOG_EDIT'],
  acquisitions: ['ACQ_PLAN_APPROVE', 'ACQ_RECEIVE'],
  loans: ['LOAN_CREATE'],
  returns: ['RETURN_PROCESS'],
  fines: ['FINANCE_COLLECT', 'FINANCE_RECONCILE', 'FINANCE_ADJUST_APPROVE'],
  inventory: ['INVENTORY_COUNT', 'INVENTORY_APPROVE', 'DISPOSAL_PROPOSE', 'DISPOSAL_APPROVE'],
  transfers: ['TRANSFER_CREATE', 'TRANSFER_APPROVE', 'TRANSFER_WAREHOUSE'],
  accounts: ['ACCOUNT_MANAGE'],
  regulations: ['REGULATION_EDIT'],
  audit: ['AUDIT_VIEW'],
  backup: ['BACKUP_MANAGE'],
};

export function canOpen(page: NavPageId, grants: readonly string[]) {
  return pageGrants[page]?.some(code => grants.includes(code)) ?? true;
}

export const Permissions = React.createContext<readonly string[]>([]);
export const usePermissions = () => React.useContext(Permissions);

export function useEffectiveGrants(account: number) {
  const [state, setState] = React.useState<{ account: number; grants: string[] }>();
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let version = 0;
    async function refresh() {
      const request = ++version;
      try {
        const result = await apiRequest<{ grants: string[] }>('/ops/permissions/me', { cache: 'no-store' });
        if (request !== version) return;
        if (!Array.isArray(result.grants)) throw new Error('Không nhận được danh sách quyền.');
        setState({ account, grants: result.grants });
        setFailed(false);
      } catch {
        if (request === version) setFailed(true);
      }
    }
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 60000);
    window.addEventListener('focus', refresh);
    window.addEventListener('permissions-changed', refresh);
    return () => {
      version++;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('permissions-changed', refresh);
    };
  }, [account]);
  return { failed, grants: state?.account === account ? state.grants : undefined };
}
