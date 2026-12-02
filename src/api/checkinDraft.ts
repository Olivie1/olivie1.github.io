export function draftKey(sessionId: string, phase: string) {
  const identity = sessionStorage.getItem(`checkin-identity:${sessionId}`);
  return identity ? `checkin-draft:${sessionId}:${identity}:${phase}` : '';
}

export function readDraft<T>(key: string, fallback: T): T {
  try { return key ? JSON.parse(sessionStorage.getItem(key) || 'null') || fallback : fallback; }
  catch { return fallback; }
}
