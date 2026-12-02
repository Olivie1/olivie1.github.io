import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ClubRequestError, ClubAthlete, Entry, clubRequest, saveSessionCredential } from '../api/club';
import { getErrorMessage } from '../api/errors';

interface Joined { athlete: ClubAthlete; device_token: string; pre_completed: boolean; post_completed: boolean }
interface Identified { athlete: ClubAthlete; consent_required: boolean }

export default function AthleteRegistration() {
  const location = useLocation();
  const navigate = useNavigate();
  const sessionId = new URLSearchParams(location.search).get('session_id') || '';
  const [entry, setEntry] = useState<Entry | null>(null);
  const [selected, setSelected] = useState<ClubAthlete | null>(null);
  const [recognized, setRecognized] = useState(false);
  const [consentRequired, setConsentRequired] = useState(true);
  const [choosing, setChoosing] = useState(true);
  const [missing, setMissing] = useState(false);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [remember, setRemember] = useState(true);
  const [accepted, setAccepted] = useState(false);
  const [minor, setMinor] = useState(false);
  const [parent, setParent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const token = useRef('');
  const [retry, setRetry] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [permanentError, setPermanentError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false); setError(''); setBlocked(false); setPermanentError(false);
    setEntry(null); setChoosing(true); setRecognized(false); setSelected(null); token.current = '';
    if (!sessionId) { setError('Отсканируйте QR текущей тренировки у тренера'); setLoaded(true); return; }
    const init = async () => {
      try {
        const data = await clubRequest<Entry>(`/checkin/${encodeURIComponent(sessionId)}/entry`);
        if (cancelled) return;
        setEntry(data);
        const key = `athlete-device:${data.club.id}`;
        const saved = sessionStorage.getItem(key) || localStorage.getItem(key);
        if (!saved) {
          try {
            const pending = JSON.parse(sessionStorage.getItem(`athlete-join:${sessionId}`) || 'null');
            if (pending) {
              const parameters = JSON.parse(pending.signature);
              const person = data.athletes.find(p => p.id === parameters.club_athlete_id);
              if (person || parameters.display_name) {
                setSelected(person || null); setMissing(!!parameters.display_name);
                setName(parameters.display_name || ''); setChoosing(false);
                setRemember(parameters.remember_device); setConsentRequired(true);
                setAccepted(parameters.consent?.accepted || false);
                setMinor(parameters.consent?.is_minor || false);
                setParent(parameters.consent?.parent_consent_confirmed || false);
                token.current = pending.token;
              }
            }
          } catch { sessionStorage.removeItem(`athlete-join:${sessionId}`); }
        }
        if (saved) {
          try {
            const result = await clubRequest<Identified>(`/checkin/${sessionId}/identify`, 'POST', undefined, undefined, saved);
            if (cancelled) return;
            const storage = localStorage.getItem(key) === saved ? localStorage : sessionStorage;
            storage.setItem(storage === localStorage ? `${key}:${result.athlete.id}` : `${key}:${result.athlete.id}:${sessionId}`, saved);
            token.current = saved; setSelected(result.athlete); setRecognized(true); setChoosing(false);
            setConsentRequired(result.consent_required); setRemember(localStorage.getItem(key) === saved);
          } catch (e) {
            if (!cancelled) {
              if (e instanceof ClubRequestError && e.status === 401) {
                for (const storage of [sessionStorage, localStorage]) {
                  for (const storedKey of Object.keys(storage)) {
                    if (storedKey.startsWith(key + ':') && storage.getItem(storedKey) === saved) storage.removeItem(storedKey);
                  }
                }
              }
              if (e instanceof ClubRequestError && e.status === 401 && sessionStorage.getItem(key) === saved) sessionStorage.removeItem(key);
              if (e instanceof ClubRequestError && e.status === 401 && localStorage.getItem(key) === saved) localStorage.removeItem(key);
              setBlocked(!(e instanceof ClubRequestError && e.status === 401));
              setError(getErrorMessage(e, 'Не удалось проверить вход. Повторите попытку'));
            }
          }
        }
      } catch (e) { if (!cancelled) { setError(getErrorMessage(e, 'Ошибка загрузки списка')); setPermanentError(e instanceof ClubRequestError && (e.status === 404 || e.status === 410)); } }
      finally { if (!cancelled) setLoaded(true); }
    };
    init();
    return () => { cancelled = true; };
  }, [sessionId, retry]);

  function choose(person: ClubAthlete | null, isMissing = false) {
    setSelected(person); setMissing(isMissing); setChoosing(false); setRecognized(false);
    setConsentRequired(true); setAccepted(false); setMinor(false); setParent(false); setError(''); token.current = person && entry ? sessionStorage.getItem(`athlete-device:${entry.club.id}:${person.id}:${sessionId}`) || localStorage.getItem(`athlete-device:${entry.club.id}:${person.id}`) || '' : '';
  }
  function switchPerson() {
    if (!entry) return;
    setRemember(false);
    setChoosing(true); setMissing(false); setRecognized(false); setSelected(null); token.current = ''; setError('');
  }
  async function submit() {
    if (!entry || busy) return;
    setBusy(true); setError('');
    try {
      const storage = remember ? localStorage : sessionStorage;
      const key = `athlete-device:${entry.club.id}`;
      const pendingKey = `athlete-join:${sessionId}`;
      const parameters = {
        ...(missing ? { display_name: name.trim() } : { club_athlete_id: selected?.id }),
        remember_device: remember,
        ...(consentRequired ? { consent: { version: entry.consent.version, accepted, is_minor: minor, parent_consent_confirmed: parent } } : {}),
      };
      const signature = JSON.stringify(parameters);
      // Persist both proofs and exact request before sending. A lost response is retryable.
      const raw = sessionStorage.getItem(pendingKey);
      let pending: { signature: string; token: string; request_id: string; registration_secret: string } | null = null;
      if (raw) { try { pending = JSON.parse(raw); } catch { sessionStorage.removeItem(pendingKey); } }
      if (!pending || pending.signature !== signature) {
        pending = { signature, token: token.current || crypto.randomUUID(), request_id: crypto.randomUUID(), registration_secret: crypto.randomUUID() };
        sessionStorage.setItem(pendingKey, JSON.stringify(pending));
      }

      // Keep the proof for this person even if the response is lost or another person is selected.
      if (selected && !missing) {
        const personKey = remember ? `${key}:${selected.id}` : `${key}:${selected.id}:${sessionId}`;
        storage.setItem(personKey, pending.token);
      }
      const result = await clubRequest<Joined>(`/checkin/${sessionId}/${missing ? 'missing-name' : 'join'}`, 'POST', {
        ...parameters, request_id: pending.request_id, registration_secret: pending.registration_secret,
      }, undefined, pending.token);
      storage.setItem(key, pending.token);
      storage.setItem(remember ? `${key}:${result.athlete.id}` : `${key}:${result.athlete.id}:${sessionId}`, pending.token);
      if (remember) sessionStorage.removeItem(key);
      else sessionStorage.setItem('temporary-athlete-club-key', key);
      saveSessionCredential(sessionId, result.device_token, remember);
      sessionStorage.removeItem(pendingKey);
      token.current = pending.token;
      if (result.post_completed) navigate('/success');
      else navigate(`/${result.pre_completed ? 'post' : 'pre'}-checkin/${sessionId}`);
    } catch (e) { setError(getErrorMessage(e, 'Не удалось войти. Повторите попытку')); }
    finally { setBusy(false); }
  }

  return <div className="ds-page min-h-screen flex justify-center px-4 py-8">
    <div className="ds-card w-full max-w-lg p-6 h-fit">
      <h1 className="text-3xl mb-2">Вход на тренировку</h1>
      {entry && <p className="text-chalk-dim mb-5">{entry.club.name}</p>}
      {!loaded && <p role="status">Загрузка списка…</p>}
      {error && <p role="alert" className="ds-error p-3 mb-4">{error}</p>}
      {loaded && error && !permanentError && <button className="ds-ghost p-3" onClick={() => setRetry(v => v + 1)}>Повторить</button>}
      {permanentError && <a className="ds-ghost p-3" href="/athlete-entry">Открыть другую ссылку</a>}
      {entry && !entry.consent.text && <p>Тренер ещё не настроил согласие. Обратитесь к нему перед заполнением.</p>}
      {entry && loaded && choosing && !blocked && <>
        {(sessionStorage.getItem(`athlete-device:${entry.club.id}`) || localStorage.getItem(`athlete-device:${entry.club.id}`)) && <button className="ds-ghost p-3" onClick={() => setRetry(v => v + 1)}>Отмена — вернуться к сохранённому имени</button>}

        <label>Выбери своё имя<input className="ds-input p-3 w-full mt-2 mb-4" value={search} onChange={e => setSearch(e.target.value)} placeholder="Поиск по имени" autoComplete="off" /></label>
        <div className="space-y-2 max-h-80 overflow-auto">
          {entry.athletes.filter(p => `${p.display_name} ${p.label}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(p =>
            <button key={p.id} className="ds-ghost p-3 w-full text-left" onClick={() => choose(p)}>{p.display_name}{p.label && <span className="block text-sm text-chalk-dim">{p.label}</span>}</button>)}
        </div>
        <button className="ds-ghost p-3 w-full mt-4" onClick={() => choose(null, true)}>Меня нет в списке</button>
      </>}
      {entry && loaded && !choosing && <>
        {missing ? <label>Как тебя зовут?<input className="ds-input w-full p-3 my-3" value={name} maxLength={100} onChange={e => setName(e.target.value)} autoComplete="name" /></label> :
          <p className="text-2xl mb-3">{recognized ? 'Ты — ' : ''}{selected?.display_name} {selected?.label}</p>}
        <button className="ds-ghost p-2 mb-4" disabled={busy} onClick={switchPerson}>{recognized ? 'Это не я' : 'Выбрать другое имя'}</button>
        {consentRequired && <div className="space-y-4 mb-5">
          <h2 className="text-xl">Согласие на обработку данных</h2>
          <p>Перед первым опросом ознакомься с условиями обработки данных.</p>
          <details><summary className="cursor-pointer">Полный текст согласия</summary><p className="whitespace-pre-wrap my-3">{entry.consent.text}</p></details>
          <label className="flex gap-3"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />Я ознакомился/ознакомилась с условиями и согласен/согласна на обработку данных</label>
          <label className="flex gap-3"><input type="checkbox" checked={minor} onChange={e => { setMinor(e.target.checked); setParent(false); }} />Я несовершеннолетний/несовершеннолетняя</label>
          {minor && <label className="flex gap-3"><input type="checkbox" checked={parent} onChange={e => setParent(e.target.checked)} />Согласие родителя или законного представителя получено</label>}
        </div>}
        {!recognized && <label className="flex gap-3 mb-5"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />Запомнить меня на этом устройстве</label>}
        <button className="ds-primary p-4 w-full" disabled={busy || !entry.consent.text || (missing && !name.trim()) || (consentRequired && (!accepted || (minor && !parent)))} onClick={submit}>{busy ? 'Вход…' : recognized ? 'Продолжить' : 'Это я, продолжить'}</button>
      </>}
    </div>
  </div>;
}
