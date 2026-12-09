import { Capacitor } from '@capacitor/core';

const CUSTOM_URL_KEY = 'shelfcare_api_url';

export function getConfiguredApiBase(): string {
  const custom = localStorage.getItem(CUSTOM_URL_KEY)?.trim();
  if (custom) return custom.replace(/\/$/, '');
  const envBase = (import.meta.env.VITE_API_URL || '').trim();
  if (envBase) return envBase.replace(/\/$/, '');
  return '';
}

export function setConfiguredApiBase(url: string): void {
  const cleaned = url.trim().replace(/\/$/, '');
  if (cleaned) {
    localStorage.setItem(CUSTOM_URL_KEY, cleaned);
  } else {
    localStorage.removeItem(CUSTOM_URL_KEY);
  }
}

export function hasRemoteServer(): boolean {
  if (getConfiguredApiBase().length > 0) return true;
  // On native mobile APK (Capacitor), same-origin is localhost/capacitor asset host, not an API server
  if (Capacitor.isNativePlatform()) return false;
  return true;
}

export function getApiUrl(path: string): string {
  return `${getConfiguredApiBase()}${path}`;
}

export function getStoredToken(): string | null {
  return localStorage.getItem('shelfcare_token');
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem('shelfcare_token', token);
  } else {
    localStorage.removeItem('shelfcare_token');
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (!hasRemoteServer()) {
    throw new ApiError('No sync server configured. Running in standalone offline mode.', 0);
  }

  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    const controller = new AbortController();
    // 45s timeout accommodates Render free-tier cold starts without falsely triggering offline mode
    const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
    response = await fetch(getApiUrl(path), {
      ...options,
      headers,
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);
  } catch {
    throw new ApiError('Unable to reach server. Working offline.', 0);
  }

  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!response.ok) {
    throw new ApiError(
      typeof json.error === 'string' ? json.error : `Request failed (${response.status})`,
      response.status
    );
  }

  return json as T;
}
