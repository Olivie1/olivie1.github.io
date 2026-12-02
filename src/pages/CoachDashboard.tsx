import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoadPlan, LoadSummary, TrainingLoadEditor, TrainingLoadSummary } from '../components/TrainingLoad';
import CoachAttention, { AttentionSnapshot } from '../components/CoachAttention';
import ClubRoster from '../components/ClubRoster';
import { Club, ClubAthlete } from '../api/club';
import { currentSession } from '../App';
import { API_BASE_URL } from '../api/baseUrl';
import { getErrorMessage } from '../api/errors';
import { PendingSessionCreation, readPendingCreation, persistCreation, clearPendingCreation } from '../api/recovery';
interface ActiveSession {
  id: string;
  qr_code_data: string;
  name_entry_enabled?: boolean;
  status: string;
  created_at: string;
  aggregated_response?: SessionSummary | null;
  load_plan?: LoadPlan | null;
}

interface SessionSummary {
  attention?: AttentionSnapshot;
  total_athletes: number;
  filled_pre: number;
  filled_post: number;
  pre_fill_rate: number;
  post_fill_rate: number;
  high_fatigue_count: number;
  high_stress_count: number;
  pain_count: number;
  pain_summary?: { with_pain: number; with_locations: number; location_missing: number; regions: { region: string; label: string; count: number }[] };
  avg_rpe?: number;
  training_load?: LoadSummary;
  extended_summary?: { facts: string[]; disclaimer: string };
}

interface CoachDashboardProps {
  token?: string;
  onLogout: () => void;
}

export default function CoachDashboard({ token, onLogout }: CoachDashboardProps) {
  const navigate = useNavigate();

  // Used only for request identity and namespacing local retries; server verifies JWT.
  const trainerId = (() => {
    try {
      const payload = JSON.parse(atob((token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return typeof payload.sub === 'string' ? payload.sub : '';
    } catch { return ''; }
  })();
  const apiUrl = API_BASE_URL;

  const [history, setHistory] = useState<ActiveSession[]>([]);
  const [displayedSessionId, setDisplayedSessionId] = useState('');
  const [restoring, setRestoring] = useState(true);
  const [pendingCreation, setPendingCreation] = useState<PendingSessionCreation | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [demoSummary, setDemoSummary] = useState<{ facts: string[]; disclaimer: string } | null>(null);
  const [groupSummary, setGroupSummary] = useState<{ facts: string[]; disclaimer: string } | null>(null);
  const [club, setClub] = useState<Club | null>(null);
  const [roster, setRoster] = useState<ClubAthlete[]>([]);
  const [rosterIds, setRosterIds] = useState<string[]>([]);
  const [extendedIds, setExtendedIds] = useState<string[]>([]);
  const [extendedEnabled, setExtendedEnabled] = useState(false);
  const rosterClubId = useRef('');
  const [duration, setDuration] = useState('60');
  const [plannedRpe, setPlannedRpe] = useState('5');
  const validLoadPlan = Number.isInteger(Number(duration)) && Number(duration) >= 1 && Number(duration) <= 1440 && plannedRpe !== '' && Number(plannedRpe) >= 1 && Number(plannedRpe) <= 10;
  const onRosterChange = useCallback((value: Club | null, people: ClubAthlete[]) => {
    setClub(value); setRoster(people);
    if (value) {
      if (rosterClubId.current !== value.id) {
        rosterClubId.current = value.id;
        setExtendedEnabled(false); setExtendedIds([]);
      }
      const pending = readPendingCreation(trainerId);
      setRosterIds(previous => pending?.club_id === value.id ? pending.roster_ids || [] :
        previous.length ? previous.filter(id => people.some(p => p.id === id && p.status !== 'archived')) : people.filter(p => p.status !== 'archived').map(p => p.id));
      if (pending?.club_id === value.id) {
        setExtendedIds(pending.extended_roster_ids || []);
        setExtendedEnabled(!!pending.extended_roster_ids?.length);
      }
    }
  }, [trainerId]);
  
  const [attention, setAttention] = useState<AttentionSnapshot | null>(null);
  const [phase, setPhase] = useState<'pre' | 'post'>('pre');
  const [loading, setLoading] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token && !currentSession?.user) {
      navigate('/coach-login');
    }
  }, [navigate, token]);

  const showSession = useCallback((session: ActiveSession) => {
    setDisplayedSessionId(session.id);
    setHistory(previous => previous.some(item => item.id === session.id) ? previous.map(item => item.id === session.id ? session : item) : [session, ...previous]);
    setAttention(session.aggregated_response?.attention || null);
    setPhase(session.status === 'active' ? 'pre' : 'post');
    setGroupSummary(null);
    if (session.status === 'active') {
      setActiveSession(session);
      setSummary(null);
    } else {
      setActiveSession(null);
      setSummary(session.aggregated_response || null);
    }
    navigate(`/dashboard?session_id=${encodeURIComponent(session.id)}`, { replace: true });
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      setRestoring(true);
      try {
        const pending = readPendingCreation(trainerId);
        setPendingCreation(pending);
        if (pending) {
          setRosterIds(pending.roster_ids || []);
          setExtendedIds(pending.extended_roster_ids || []);
          setExtendedEnabled(!!pending.extended_roster_ids?.length);
          if (pending.duration_minutes !== undefined) setDuration(String(pending.duration_minutes));
          if (pending.planned_rpe !== undefined) setPlannedRpe(String(pending.planned_rpe));
        }
        const headers = { Authorization: `Bearer ${token || localStorage.getItem('coach_token')}` };
        const r = await fetch(`${apiUrl}/api/sessions?limit=50`, { headers });
        if (r.status === 401) { onLogout(); navigate('/coach-login', { replace: true }); return; }
        const d = await r.json(); if (!r.ok) throw new Error(d.error || d.detail || 'Ошибка восстановления сессий');
        if (cancelled) return;
        const sessions: ActiveSession[] = d.data;
        setHistory(sessions);
        const rememberedId = new URLSearchParams(window.location.search).get('session_id');
        let chosen = sessions.find(session => session.id === rememberedId);
        if (rememberedId && !chosen) {
          const detail = await fetch(`${apiUrl}/api/sessions/${encodeURIComponent(rememberedId)}`, { headers });
          const result = await detail.json(); if (!detail.ok) throw new Error(result.error || result.detail || 'Сессия недоступна');
          chosen = result.data;
        }
        if (!chosen && !pending) chosen = sessions.find(session => session.status === 'active') || sessions[0];
        if (chosen && !cancelled) showSession(chosen);
      } catch (e) {
        if (!cancelled) setError(getErrorMessage(e, 'Ошибка восстановления сессий'));
      } finally {
        if (!cancelled) setRestoring(false);
      }
    };
    restore();
    return () => { cancelled = true; };
  }, [apiUrl, token, trainerId, showSession, onLogout, navigate]);

  useEffect(() => {
    if (!activeSession) return;
    let cancelled = false;
    let fetching = false;
    const fetchCheckIns = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const headers = { Authorization: `Bearer ${token || localStorage.getItem('coach_token')}` };
        const state = await fetch(`${apiUrl}/api/sessions/${activeSession.id}`, { headers });
        const current = await state.json(); if (!state.ok) throw new Error(current.error || current.detail || 'Ошибка обновления');
        if (cancelled) return;
        if (current.data.status !== 'active') { showSession(current.data); return; }
        if (JSON.stringify(current.data.load_plan) !== JSON.stringify(activeSession.load_plan)) {
          setActiveSession(current.data);
          setHistory(previous => previous.map(s => s.id === current.data.id ? current.data : s));
        }
        const res = await fetch(`${apiUrl}/api/sessions/${activeSession.id}/attention`, { headers });
        const data = await res.json(); if (!res.ok) throw new Error(data.error || data.detail || 'Ошибка загрузки ответов');
        if (cancelled) return;
        setAttention(data.data);
        const summaryRes = await fetch(`${apiUrl}/api/sessions/${activeSession.id}/summary`, { headers });
        const summaryData = await summaryRes.json(); if (!summaryRes.ok) throw new Error(summaryData.error || summaryData.detail || 'Ошибка загрузки сводки');
        if (!cancelled) setGroupSummary(summaryData.data.selected > 0 ? summaryData.data : null);
      } catch (e) {
        if (!cancelled) setError(getErrorMessage(e, 'Ошибка обновления'));
      } finally { fetching = false; }
    };
    fetchCheckIns();
    const intervalId = setInterval(fetchCheckIns, 5000);
    return () => { cancelled = true; clearInterval(intervalId); };
  }, [activeSession, apiUrl, token, showSession]);

  const loadOptional = async (kind: 'candidates' | 'demo-summary') => {
    setError('');
    try {
      const r = await fetch(`${apiUrl}/api/extended/${kind}`, { headers: { Authorization: `Bearer ${token || localStorage.getItem('coach_token')}` } });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || d.detail);
      setDemoSummary(d.data);
    } catch (e) { setError(getErrorMessage(e, 'Ошибка загрузки')); }
  };

  const handleCreateSession = async () => {
    if (loading || restoring || (!pendingCreation && !validLoadPlan)) return;
    setLoading(true);
    setError('');
    try {
      const pending = readPendingCreation(trainerId) || {
        request_id: crypto.randomUUID(),
        athlete_count: rosterIds.length,
        duration_minutes: Number(duration),
        planned_rpe: Number(plannedRpe),
        extended_participant_ids: [],
        extended_athlete_ids: [],
        club_id: club?.id,
        roster_ids: rosterIds,
        extended_roster_ids: extendedEnabled ? extendedIds.filter(id => rosterIds.includes(id)) : [],
      };
      persistCreation(trainerId, pending);
      setPendingCreation(pending);
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token || localStorage.getItem('coach_token')}` };
      const res = await fetch(`${apiUrl}/api/sessions`, {
        method: 'POST', headers, body: JSON.stringify({ trainer_id: trainerId, ...pending }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 400 || res.status === 422) { clearPendingCreation(trainerId); setPendingCreation(null); }
        throw new Error(data.error || data.detail || 'Не удалось создать сессию');
      }
      navigate(`/dashboard?session_id=${encodeURIComponent(data.data.id)}`, { replace: true });
      clearPendingCreation(trainerId);
      setPendingCreation(null);
      setExtendedIds([]);
      setExtendedEnabled(false);
      let session: ActiveSession = data.data;
      if (session.status !== 'active') {
        const detail = await fetch(`${apiUrl}/api/sessions/${session.id}`, { headers });
        const result = await detail.json(); if (!detail.ok) throw new Error(result.error || result.detail || 'Ошибка загрузки итогов');
        session = result.data;
        showSession(session);
      } else showSession(session);
      setHistory(previous => [session, ...previous.filter(item => item.id !== session.id)]);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Не удалось создать сессию. Повторите запрос.'));
    } finally { setLoading(false); }
  };

  const handleCloseSession = async () => {
    if (!activeSession) return;
    setLoading(true);
    setError('');
    try {
      const authToken = token || localStorage.getItem('coach_token');
      const headers: Record<string, string> = {};
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const res = await fetch(`${apiUrl}/api/sessions/${activeSession.id}/close`, {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to close session');
      
      setSummary(data.data.aggregated_response);
      setAttention(data.data.aggregated_response.attention || null);
      setPhase('post');
      setActiveSession(null);
      const closed = { ...activeSession, status: 'closed', aggregated_response: data.data.aggregated_response };
      setHistory(previous => previous.map(session => session.id === closed.id ? closed : session));
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to close session'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ds-page min-h-screen">
      <div className="bg-panel border-b ds-divider mb-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-display text-chalk">Кабинет тренера</h1>
              <p className="text-chalk-dim mt-1">Самочувствие команды и ответы на тренировку</p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        {restoring && <p>Восстановление сессий…</p>}
        {pendingCreation && <div role="status"><p>Создание сессии ещё не подтверждено. Повторите тот же запрос — новая копия не появится.</p><button className="ds-ghost p-3" disabled={loading || restoring} onClick={handleCreateSession}>Восстановить создание</button></div>}
        {error && (
          <div className="ds-error mb-6 p-4 text-sm">
            {error}
          </div>
        )}

        {attention && <CoachAttention data={attention} phase={phase} onPhaseChange={setPhase} closed={!activeSession} />}
        {activeSession && !attention && <p role="status" className="mb-6">Загрузка светофора…</p>}

        <details className="mb-6">
          <summary className="cursor-pointer text-lg mb-3">Выбор тренировки и демо</summary>
          <div className="mt-3">
        {history.length > 0 && <label className="block mb-4">Тренировочные сессии:
          <select className="ds-input p-3" disabled={restoring || loading} value={displayedSessionId} onChange={e => { const chosen = history.find(session => session.id === e.target.value); if (chosen) showSession(chosen); }}>
            <option value="">Выберите сессию</option>
            {history.map(session => <option key={session.id} value={session.id}>{new Date(session.created_at).toLocaleString('ru')} — {session.status === 'active' ? 'активна' : 'завершена'}</option>)}
          </select>
        </label>}
        <button className="ds-ghost p-3 mb-4" onClick={() => loadOptional('demo-summary')}>Демо: показать сводку</button>
        {demoSummary && <div className="ds-card p-6 mb-6"><h2 className="text-2xl">Демо — вымышленные данные</h2>{demoSummary.facts.map((fact, i) => <p key={i}>{fact}</p>)}<p>{demoSummary.disclaimer}</p><button className="ds-ghost p-3" onClick={() => setDemoSummary(null)}>Закрыть демо</button></div>}
          </div>
        </details>

        <details className="mb-6" open={!activeSession && !summary}>
          <summary className="cursor-pointer text-lg mb-3">Список и настройки клуба</summary>
          <ClubRoster token={token || localStorage.getItem('coach_token') || ''} onChange={onRosterChange} />
        </details>

        {!restoring && !activeSession && !summary && (
          <div className="ds-card ds-mobile-card p-8 text-center max-w-lg mx-auto mt-12">
            <h2 className="text-2xl font-display text-chalk mb-4">Начать тренировку</h2>
            <p className="text-chalk-dim mb-6">
              Создайте новую сессию, чтобы сгенерировать QR-код для спортсменов.
            </p>
            
            <div className="mb-6 text-left">
              <h3 className="text-lg mb-2">Состав тренировки ({rosterIds.length})</h3>
              {!club && <p>Сначала создайте или выберите клуб.</p>}
              {club && !club.consent_version && <p>Добавьте текст согласия в настройках клуба.</p>}
              {roster.filter(p => p.status !== 'archived').map(p => <div key={p.id} className="flex flex-wrap gap-4 my-2">
                <label><input type="checkbox" disabled={!!pendingCreation || loading} checked={rosterIds.includes(p.id)} onChange={e => setRosterIds(ids => e.target.checked ? [...ids, p.id] : ids.filter(id => id !== p.id))} /> {p.display_name} {p.label}</label>
              </div>)}
            </div>

            <fieldset className="text-left mb-6 ds-metric p-4" disabled={!!pendingCreation || loading}>
              <legend className="px-2">Расширенный режим</legend>
              <label className="flex gap-3"><input aria-label="Включить расширенный режим" type="checkbox" checked={extendedEnabled} onChange={e => { setExtendedEnabled(e.target.checked); if (!e.target.checked) setExtendedIds([]); }} />Включить для исследований с врачом</label>
              {extendedEnabled && <>
                <p className="text-chalk-dim my-3">Хват, пульс, питьё, еда и кофеин. Выберите участников; вопросы добровольные.</p>
                {roster.filter(p => rosterIds.includes(p.id) && p.status !== 'archived').map(p => <label key={p.id} className="flex gap-3 my-2"><input type="checkbox" aria-label={`Расширенный режим: ${p.display_name}`} checked={extendedIds.includes(p.id)} onChange={e => setExtendedIds(ids => e.target.checked ? [...ids, p.id] : ids.filter(id => id !== p.id))} />{p.display_name} {p.label}</label>)}
                {extendedIds.filter(id => rosterIds.includes(id)).length === 0 && <p className="text-chalk-dim">Никто не выбран — у всех будет только основной опрос.</p>}
              </>}
            </fieldset>

            <div className="text-left space-y-3 mb-6">
              <label className="block">Плановая длительность, мин<input aria-label="Плановая длительность, мин" className="ds-input p-3" type="number" min={1} max={1440} step={1} disabled={!!pendingCreation || loading} value={duration} onChange={e => setDuration(e.target.value)} /></label>
              <label className="block">Плановый RPE (1–10)<input aria-label="Плановый RPE" className="ds-input p-3" type="number" min={1} max={10} step={0.5} disabled={!!pendingCreation || loading} value={plannedRpe} onChange={e => setPlannedRpe(e.target.value)} /></label>
              {validLoadPlan && <p>Плановая нагрузка: {Number(duration) * Number(plannedRpe)} усл. ед. (RPE × минуты)</p>}
            </div>

            <button
              onClick={handleCreateSession}
              disabled={loading || (!pendingCreation && (!club?.consent_version || rosterIds.length === 0 || !validLoadPlan))}
              className="ds-primary py-4 px-8 w-full"
            >
              {loading ? 'Создание...' : pendingCreation ? 'Повторить создание' : 'Сгенерировать QR-код'}
            </button>
          </div>
        )}

        {activeSession?.load_plan && <TrainingLoadEditor plan={activeSession.load_plan} sessionId={activeSession.id} token={token || localStorage.getItem('coach_token') || ''} onChange={plan => {
          const updated = { ...activeSession, load_plan: plan };
          setActiveSession(updated);
          setHistory(previous => previous.map(s => s.id === updated.id ? updated : s));
        }} />}
        {activeSession && <details className="ds-card p-5 mb-6">
          <summary className="cursor-pointer text-lg">QR и управление тренировкой</summary>
          <div className="mt-4 flex flex-wrap gap-6 items-center">
            {activeSession.name_entry_enabled !== false && <div className="bg-white p-3 rounded-lg"><img src={activeSession.qr_code_data} alt="Session QR" className="w-48 h-48" /></div>}
            <div>{activeSession.name_entry_enabled === false ? <>
              <p>В этой тренировке нет входа по имени. Создайте новую тренировку со списком клуба.</p>
              <button className="ds-primary p-3" onClick={() => { setActiveSession(null); setSummary(null); setAttention(null); setDisplayedSessionId(''); navigate('/dashboard', { replace: true }); }}>Создать новую тренировку</button>
              </> : <>
              <p className="text-chalk-dim mb-4">Покажите QR спортсменам или отправьте ссылку.</p>
              <input aria-label="Ссылка для учеников" className="ds-input p-3" readOnly value={`${window.location.origin}/register-athlete?session_id=${encodeURIComponent(activeSession.id)}`} />
              <button className="ds-ghost p-3" onClick={async () => {
                try { await navigator.clipboard.writeText(`${window.location.origin}/register-athlete?session_id=${encodeURIComponent(activeSession.id)}`); setCopyMessage('Ссылка скопирована'); }
                catch { setCopyMessage('Выделите ссылку в поле и скопируйте вручную'); }
              }}>Скопировать ссылку для учеников</button><p role="status">{copyMessage}</p>
              </>}
              <button onClick={handleCloseSession} disabled={loading} className="ds-ghost">{loading ? 'Завершение…' : 'Завершить тренировку'}</button>
            </div>
          </div>
        </details>}

        {activeSession && groupSummary && <div className="ds-card p-6 mt-6"><h2 className="text-xl">Групповая сводка расширенного режима</h2>{groupSummary.facts.map((fact, i) => <p key={i}>{fact}</p>)}<p>{groupSummary.disclaimer}</p></div>}
        {summary && !activeSession && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="ds-card ds-mobile-card p-8">
              <h2 className="text-3xl font-display text-chalk mb-8">Итоги тренировки</h2>
              
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                <div className="ds-metric p-4 text-center">
                  <div className="text-sm text-chalk-dim mb-1">Спортсменов</div>
                  <div className="ds-metric-value text-2xl text-chalk">{summary.total_athletes ?? 'Нет данных'}</div>
                </div>
                <div className="ds-metric p-4 text-center">
                  <div className="text-sm text-chalk-dim mb-1">Заполнили самочувствие</div>
                  <div className="ds-metric-value text-2xl text-chalk">{summary.filled_pre ?? 'Нет данных'}{typeof summary.pre_fill_rate === 'number' && ` (${summary.pre_fill_rate}%)`}</div>
                </div>
                <div className="ds-metric p-4 text-center">
                  <div className="text-sm text-chalk-dim mb-1">Средний RPE</div>
                  <div className="ds-metric-value text-2xl text-chalk">{summary.avg_rpe ? summary.avg_rpe.toFixed(1) : '-'}</div>
                </div>
                <div className="ds-metric p-4 text-center">
                  <div className="text-sm text-chalk-dim mb-1">Жалобы на боль</div>
                  <div className="ds-metric-value text-2xl text-chalk inline-flex items-center gap-2"><span className="ds-led ds-led-high"></span>{summary.pain_count ?? 'Нет данных'}</div>
                </div>
              </div>

              {summary.pain_summary && summary.pain_summary.with_pain > 0 && <section className="mb-5" aria-label="Места боли в итогах"><h3 className="text-xl mb-2">Боль: {summary.pain_summary.with_pain} спортсменов</h3>
                <p>{summary.pain_summary.regions.map(r => `${r.label} — ${r.count}`).join(', ')}</p>
                {summary.pain_summary.location_missing > 0 && <p>Место не указано: {summary.pain_summary.location_missing}</p>}
                <p className="text-chalk-dim">Один спортсмен может отметить несколько мест.</p>
              </section>}
              {summary.training_load && <TrainingLoadSummary summary={summary.training_load} />}
              {summary.extended_summary && <details><summary>Сводка расширенного режима</summary>{summary.extended_summary.facts.map((fact, i) => <p key={i}>{fact}</p>)}<p>{summary.extended_summary.disclaimer}</p></details>}

            </div>

            <button
              onClick={() => {
                setSummary(null);
                setAttention(null);
                setActiveSession(null);
                setDisplayedSessionId('');
                navigate('/dashboard', { replace: true });
              }}
              className="ds-primary py-4 px-8 w-full md:w-auto"
            >
              Начать новую сессию
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
