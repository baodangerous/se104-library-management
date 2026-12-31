import type { AuthUser, UserRole } from '../types/library';
import { apiRequest, getAuthToken, setAuthToken } from './apiClient';

const SESSION_KEY = 'uit_library_session_v2';

interface StoredSession {
  user: AuthUser;
  mode: 'portal' | 'workspace';
}

export interface ReaderRegistrationRequest {
  Email: string;
  HoTen: string;
  NgaySinh: string;
  DiaChi: string;
  NgayGui: string;
}

export interface CardApplication {
  MaDocGia?: string;
  hasActiveCard?: boolean;
  applicationStatus: 'NONE' | 'PENDING' | 'REJECTED' | 'APPROVED';
  rejectionReason?: string;
  NgaySinh?: string;
  DiaChi?: string;
}

export interface UnlinkedReaderAccount {
  MaTaiKhoan: number;
  Email: string;
  HoTen: string;
  NgayTao: string;
}

export interface PendingAccountApproval {
  MaTaiKhoan: number;
  Email: string;
  HoTen: string;
  NgayTao: string;
  TrangThai: 'PENDING' | 'PENDING_APPROVAL';
}

export interface PersonalProfile {
  HoTen: string;
  Email: string;
  DiaChi: string | null;
  MaDocGia: string | null;
}

function saveStoredSession(session: StoredSession | null, remember = false): void {
  try {
    if (typeof window === 'undefined') return;
    if (!session) {
      window.localStorage.removeItem(SESSION_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
    } else {
      const destination = remember ? window.localStorage : window.sessionStorage;
      const other = remember ? window.sessionStorage : window.localStorage;
      destination.setItem(SESSION_KEY, JSON.stringify(session));
      other.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function readStoredSession(): StoredSession | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SESSION_KEY) || window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed.user || typeof parsed.user.MaTaiKhoan !== 'number') return null;
    return {
      user: parsed.user,
      mode: parsed.mode === 'workspace' ? 'workspace' : 'portal',
    };
  } catch {
    return null;
  }
}

export const authService = {
  restoreSession(): { user: AuthUser; mode: 'portal' | 'workspace' } | null {
    const token = getAuthToken();
    const saved = readStoredSession();
    if (!token || !saved) {
      saveStoredSession(null);
      setAuthToken(null);
      return null;
    }
    return saved;
  },

  async verifySession(): Promise<AuthUser | null> {
    if (!getAuthToken()) return null;
    try {
      const res = await apiRequest<{ user: AuthUser }>('/auth/me');
      const current = readStoredSession();
      const remember = typeof window !== 'undefined' && window.localStorage.getItem(SESSION_KEY) !== null;
      saveStoredSession({ user: res.user, mode: current?.mode ?? 'portal' }, remember);
      return res.user;
    } catch {
      this.logout();
      return null;
    }
  },

  saveMode(userId: number, mode: 'portal' | 'workspace'): void {
    const current = readStoredSession();
    if (current && current.user.MaTaiKhoan === userId) {
      const remember = typeof window !== 'undefined' && window.localStorage.getItem(SESSION_KEY) !== null;
      saveStoredSession({ user: current.user, mode }, remember);
    }
  },

  async login(email: string, matKhau: string, remember = false): Promise<AuthUser> {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), password: matKhau }),
    });
    setAuthToken(res.token, remember);
    saveStoredSession({ user: res.user, mode: 'workspace' }, remember);
    return res.user;
  },

  async getPersonalProfile(): Promise<PersonalProfile> {
    return apiRequest('/auth/profile', { cache: 'no-store' });
  },

  async updatePersonalProfile(payload: { HoTen: string; DiaChi?: string }): Promise<{ success: boolean; HoTen: string }> {
    const result = await apiRequest<{ success: boolean; HoTen: string }>('/auth/profile', {
      method: 'PUT', body: JSON.stringify(payload),
    });
    const saved = readStoredSession();
    if (saved) {
      const remember = typeof window !== 'undefined' && window.localStorage.getItem(SESSION_KEY) !== null;
      saveStoredSession({ ...saved, user: { ...saved.user, HoTen: result.HoTen } }, remember);
    }
    window.dispatchEvent(new CustomEvent('account-profile-updated', { detail: { HoTen: result.HoTen } }));
    return result;
  },

  async loginWithGoogle(credential: string, remember = false): Promise<AuthUser> {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
    setAuthToken(res.token, remember);
    saveStoredSession({ user: res.user, mode: 'workspace' }, remember);
    return res.user;
  },

  async register(payload: { fullName: string; email: string; password: string }): Promise<{ success: boolean; message: string }> {
    return apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async verifyRegistration(token: string): Promise<{ success: boolean; message: string }> {
    return apiRequest('/auth/verify-registration', { method: 'POST', body: JSON.stringify({ token }) });
  },

  async cardApplication(): Promise<CardApplication> {
    return apiRequest('/auth/card-application');
  },

  async applyForCard(birthDate: string, address: string): Promise<CardApplication> {
    return apiRequest('/auth/card-application', { method: 'POST', body: JSON.stringify({ birthDate, address }) });
  },

  async pendingCardCount(): Promise<number> {
    const data = await apiRequest<{ pendingCards: number }>('/auth/reader-registrations/count');
    return data.pendingCards;
  },

  async listReaderRegistrations(): Promise<ReaderRegistrationRequest[]> {
    return apiRequest<ReaderRegistrationRequest[]>('/auth/reader-registrations');
  },

  async listPendingAccountApprovals(): Promise<PendingAccountApproval[]> {
    return apiRequest<PendingAccountApproval[]>('/auth/account-approvals');
  },

  async createReaderAccount(payload: { HoTen: string; Email: string }): Promise<{ emailSent: boolean }> {
    return apiRequest('/auth/reader-accounts', { method: 'POST', body: JSON.stringify(payload) });
  },

  async resendReaderAccountActivation(accountId: number): Promise<{ emailSent: boolean }> {
    return apiRequest(`/auth/reader-accounts/${accountId}/resend-activation`, { method: 'POST' });
  },

  async approvePendingAccount(accountId: number, forceEmailConfirmation = false): Promise<{ success: boolean; emailSent: boolean; message: string }> {
    return apiRequest(`/auth/account-approvals/${accountId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ forceEmailConfirmation }),
    });
  },

  async approveReaderRegistration(email: string, readerTypeId: string): Promise<{ success: boolean; MaDocGia: string; emailSent: boolean; message: string }> {
    return apiRequest(`/auth/reader-registrations/${encodeURIComponent(email)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ readerTypeId }),
    });
  },

  async rejectReaderRegistration(email: string, reason: string): Promise<{ success: boolean; emailSent: boolean; message: string }> {
    return apiRequest(`/auth/reader-registrations/${encodeURIComponent(email)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async listUnlinkedReaderAccounts(): Promise<UnlinkedReaderAccount[]> {
    return apiRequest<UnlinkedReaderAccount[]>('/auth/unlinked-reader-accounts');
  },

  async approveUnlinkedReaderAccount(accountId: number, details: { readerTypeId: string; birthDate: string; address: string }): Promise<{ success: boolean; MaDocGia: string; emailSent: boolean; message: string }> {
    return apiRequest(`/auth/unlinked-reader-accounts/${accountId}/approve`, {
      method: 'POST',
      body: JSON.stringify(details),
    });
  },

  async requestPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
    return apiRequest('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
  },

  async activate(token: string) {
    return apiRequest('/auth/activate', {
      method: 'POST', body: JSON.stringify({ token }),
    });
  },

  async resetPassword(token: string, newPassword: string, confirmPassword: string): Promise<{ success: boolean; message: string }> {
    return apiRequest('/auth/reset-password', {
      method: 'POST', body: JSON.stringify({ token, newPassword, confirmPassword }),
    });
  },

  async demoLogin(role: UserRole): Promise<AuthUser> {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    setAuthToken(res.token);
    saveStoredSession({ user: res.user, mode: 'workspace' });
    return res.user;
  },

  async changePassword(
    MatKhauHienTai: string,
    MatKhauMoi: string,
    XacNhanMatKhau: string
  ): Promise<{ success: boolean; message: string }> {
    return apiRequest<{ success: boolean; message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword: MatKhauHienTai, newPassword: MatKhauMoi, confirmPassword: XacNhanMatKhau }),
    });
  },

  logout(): void {
    setAuthToken(null);
    saveStoredSession(null);
  },
};

