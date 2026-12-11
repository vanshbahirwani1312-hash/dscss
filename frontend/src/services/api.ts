const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getAccessToken(): string | null {
  return sessionStorage.getItem('sevasetu_access_token');
}

export function setAccessToken(token: string | null) {
  localStorage.removeItem('sevasetu_access_token');
  if (token) {
    sessionStorage.setItem('sevasetu_access_token', token);
  } else {
    sessionStorage.removeItem('sevasetu_access_token');
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<{ success: boolean; data: T; message?: string }> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const json = await res.json().catch(() => ({
    success: false,
    message: `Server returned HTTP ${res.status}`,
  }));

  if (!res.ok || !json.success) {
    const details =
      Array.isArray(json.errors) && json.errors.length > 0
        ? `: ${json.errors
            .map((e: { field?: string; message: string }) => (e.field ? `${e.field} (${e.message})` : e.message))
            .join(', ')}`
        : '';
    throw new Error((json.message || `Request failed (${res.status})`) + details);
  }

  return json;
}
