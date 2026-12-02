import { API_BASE_URL } from '../api/baseUrl';
import { ReactNode, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ClubRequestError, sessionCredential } from '../api/club';

interface Status { response_id: string; name: string; consent_required: boolean; pre_completed: boolean; post_completed: boolean }

export default function AthleteAccess({ sessionId, phase, children }: { sessionId: string; phase: 'pre' | 'post'; children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const credential = sessionCredential(sessionId);
  const entry = `/register-athlete?session_id=${encodeURIComponent(sessionId)}`;
  useEffect(() => {
    let cancelled = false;
    setError(''); setStatus(null); setDenied(false);
    if (!credential) return;
    // This endpoint uses the session credential, not the permanent device key.
    const check = async () => {
      const response = await fetch(`${API_BASE_URL}/api/checkin/${encodeURIComponent(sessionId)}/status`, { headers: { 'X-Device-Token': credential } });
      const body = await response.json().catch(() => ({ error: 'Сервер временно недоступен. Повтори попытку' }));
      if (!response.ok) throw new ClubRequestError(body.error || body.detail || 'Не удалось проверить вход', response.status);
      if (!cancelled) {
        sessionStorage.setItem(`checkin-identity:${sessionId}`, body.data.response_id);
        setStatus(body.data);
      }
    };
    check().catch(e => {
      if (cancelled) return;
      setDenied(e instanceof ClubRequestError && [401, 403, 410].includes(e.status));
      setError(e instanceof TypeError ? 'Не удалось связаться с сервером. Проверь интернет и повтори попытку' : e instanceof Error ? e.message : 'Не удалось проверить вход');
    });
    return () => { cancelled = true; };
  }, [sessionId, credential, attempt]);
  if (!credential || status?.consent_required) return <Navigate to={entry} replace />;
  if (error) return <div className="ds-card p-6"><p role="alert">{error}</p>{!denied && <button className="ds-primary p-3" onClick={() => setAttempt(v => v + 1)}>Повторить</button>}<Link className="ds-ghost p-3" to={entry}>Повторить вход</Link></div>;
  if (!status) return <p role="status">Проверяем вход…</p>;
  if (status.post_completed) return <Navigate to="/success" replace />;
  if (phase === 'pre' && status.pre_completed) return <Navigate to={`/post-checkin/${sessionId}`} replace />;
  if (phase === 'post' && !status.pre_completed) return <Navigate to={`/pre-checkin/${sessionId}`} replace />;
  return <><p className="px-4 py-2">{status.name}</p>{children}</>;
}
