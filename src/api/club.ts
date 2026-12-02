import { API_BASE_URL } from './baseUrl';

export interface Club { id: string; name: string; consent_text: string; consent_version: string }
export interface ClubAthlete { id: string; display_name: string; label: string; status: 'active' | 'pending' | 'archived'; has_device?: boolean }
export interface Entry { club: { id: string; name: string }; athletes: ClubAthlete[]; consent: { text: string; version: string } }

export class ClubRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function clubRequest<T>(path: string, method = 'GET', body?: unknown, token?: string, device?: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/api${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(device ? { 'X-Athlete-Device': device } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => { throw new ClubRequestError('Не удалось связаться с сервером. Проверь интернет и повтори попытку', 0); });
  const data = await response.json().catch(() => ({ error: 'Сервер временно недоступен. Повтори попытку' }));
  if (!response.ok) throw new ClubRequestError(data.error || data.detail || 'Не удалось выполнить запрос', response.status);
  return data.data;
}

export function sessionCredential(sessionId: string): string | null {
  return sessionStorage.getItem(`device_token:${sessionId}`) || localStorage.getItem(`device_token:${sessionId}`);
}

export function saveSessionCredential(sessionId: string, token: string, remember: boolean) {
  localStorage.removeItem(`device_token:${sessionId}`);
  sessionStorage.removeItem(`device_token:${sessionId}`);
  (remember ? localStorage : sessionStorage).setItem(`device_token:${sessionId}`, token);
}
