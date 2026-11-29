const TOKEN_KEY = 'uit_library_jwt_v1';
const API_BASE_URL = ((import.meta.env && import.meta.env.VITE_API_BASE_URL) || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE_URL}/api${path}`;
}

export function getAuthToken(): string | null {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return null;
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
    if (!token) {
      window.localStorage.removeItem(TOKEN_KEY);
    } else {
      window.localStorage.setItem(TOKEN_KEY, token);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(apiUrl(path), {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && token) {
      setAuthToken(null);
    }
    throw new Error(data?.error || `Lỗi máy chủ (${res.status}).`);
  }

  return data as T;
}




