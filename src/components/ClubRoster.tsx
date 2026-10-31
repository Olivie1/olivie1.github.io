import { useCallback, useEffect, useRef, useState } from 'react';
import { Club, ClubAthlete, clubRequest } from '../api/club';
import { getErrorMessage } from '../api/errors';

interface Props { token: string; onChange: (club: Club | null, athletes: ClubAthlete[]) => void }
interface ImportRow { display_name: string; label: string }
interface Legacy { response_id: string; first_seen: string }

export default function ClubRoster({ token, onChange }: Props) {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubId, setClubId] = useState('');
  const [athletes, setAthletes] = useState<ClubAthlete[]>([]);
  const [legacy, setLegacy] = useState<Legacy[]>([]);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [consent, setConsent] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [edit, setEdit] = useState<{ id: string; display_name: string; label: string } | null>(null);
  const [legacyEdit, setLegacyEdit] = useState<{ response_id: string; display_name: string; label: string } | null>(null);
  const importId = useRef('');
  const selected = clubs.find(c => c.id === clubId);

  const load = useCallback(async (id: string) => {
    const [people, old] = await Promise.all([
      clubRequest<ClubAthlete[]>(`/clubs/${id}/athletes`, 'GET', undefined, token),
      clubRequest<Legacy[]>(`/clubs/${id}/legacy`, 'GET', undefined, token),
    ]);
    return { people, old };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    clubRequest<Club[]>('/clubs', 'GET', undefined, token).then(items => {
      if (!cancelled) { setClubs(items); setClubId(items[0]?.id || ''); }
    }).catch(e => { if (!cancelled) setError(getErrorMessage(e, 'Ошибка загрузки клубов')); });
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    setAthletes([]); setLegacy([]); setRows([]); setEdit(null); setLegacyEdit(null); setMessage('');
    onChange(null, []);
    setConsent(selected?.consent_text || '');
    if (clubId) load(clubId).then(({ people, old }) => {
      if (!cancelled) { setAthletes(people); setLegacy(old); onChange(selected || null, people); }
    }).catch(e => { if (!cancelled) setError(getErrorMessage(e, 'Ошибка загрузки списка')); });
    return () => { cancelled = true; };
  }, [clubId, selected, load, onChange]);

  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await work(); } catch (e) { setError(getErrorMessage(e, 'Не удалось сохранить')); }
    finally { setBusy(false); }
  }
  async function refresh() {
    const { people, old } = await load(clubId);
    setAthletes(people); setLegacy(old); onChange(selected || null, people);
  }
  const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const collisions = rows.map((row, i) => !normalized(row.display_name) ||
    rows.some((other, j) => i !== j && normalized(other.display_name) === normalized(row.display_name) && normalized(other.label) === normalized(row.label)) ||
    athletes.some(p => normalized(p.display_name) === normalized(row.display_name) && normalized(p.label) === normalized(row.label)));

  return <section className="ds-card p-6 mb-6" aria-label="Список клуба">
    <h2 className="text-2xl mb-4">Список клуба</h2>
    {error && <p role="alert" className="ds-error p-3 mb-3">{error}</p>}
    {message && <p role="status">{message}</p>}
    <div className="flex flex-wrap gap-3 mb-4">
      {clubs.length > 0 && <label>Клуб<select aria-label="Клуб" className="ds-input p-3" value={clubId} disabled={busy} onChange={e => setClubId(e.target.value)}>{clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <label>Название нового клуба<input className="ds-input p-3" value={name} onChange={e => setName(e.target.value)} maxLength={100} /></label>
      <button className="ds-ghost p-3" disabled={busy || !name.trim()} onClick={() => action(async () => {
        const club = await clubRequest<Club>('/clubs', 'POST', { name }, token);
        setClubs(items => [...items.filter(c => c.id !== club.id), club]); setClubId(club.id); setName('');
      })}>Создать клуб</button>
    </div>
    {selected && <>
      <details className="mb-5">
        <summary className="cursor-pointer">Согласие {selected.consent_version ? 'настроено' : '— требуется настройка'}</summary>
        <p className="text-chalk-dim my-3">Вставьте утверждённый полный текст: цель, состав данных, получатель и порядок обращения. Изменение текста потребует нового подтверждения спортсменами.</p>
        <label>Полный текст согласия<textarea className="ds-input p-3 w-full" rows={6} maxLength={20000} value={consent} onChange={e => setConsent(e.target.value)} /></label>
        <button className="ds-ghost p-3 mt-2" disabled={busy || consent.trim().length < 20} onClick={() => action(async () => {
          const updated = await clubRequest<{ consent_text: string; consent_version: string }>(`/clubs/${clubId}/consent`, 'PUT', { text: consent }, token);
          setClubs(items => items.map(c => c.id === clubId ? { ...c, ...updated } : c)); setMessage('Текст согласия сохранён');
        })}>Сохранить текст согласия</button>
      </details>
      <details className="mb-5">
        <summary className="cursor-pointer">Добавить спортсменов — по одному имени на строку</summary>
        <label>Имена<textarea className="ds-input w-full p-3 mt-3" rows={5} placeholder={'Иван Петров\nМария Соколова'} value={text} onChange={e => { setText(e.target.value); setRows([]); }} /></label>
        <button className="ds-ghost p-3 my-2" disabled={busy || !text.trim()} onClick={() => {
          setRows(text.split(/\r?\n/).map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean).map(display_name => ({ display_name, label: '' })));
          importId.current = crypto.randomUUID();
        }}>Предпросмотр</button>
        {rows.length > 0 && <div><p>Совпадающие имена различайте подписью. Сохраняется весь список целиком.</p>
          {rows.map((row, i) => <div key={i} className="flex flex-wrap gap-2 my-2">
            <input aria-label={`Имя ${i + 1}`} className="ds-input p-2" maxLength={100} value={row.display_name} disabled={busy} onChange={e => { setRows(items => items.map((r, j) => j === i ? { ...r, display_name: e.target.value } : r)); importId.current = crypto.randomUUID(); }} />
            <input aria-label={`Подпись ${i + 1}`} className="ds-input p-2" placeholder="Группа (для тёзок)" maxLength={60} value={row.label} disabled={busy} onChange={e => { setRows(items => items.map((r, j) => j === i ? { ...r, label: e.target.value } : r)); importId.current = crypto.randomUUID(); }} />
            <button className="ds-ghost p-2" disabled={busy} onClick={() => { setRows(items => items.filter((_, j) => j !== i)); importId.current = crypto.randomUUID(); }}>Убрать строку</button>
            {collisions[i] && <span className="text-flag-warn">Пустое имя или совпадение — исправьте строку</span>}
          </div>)}
          <button className="ds-primary p-3" disabled={busy || rows.length > 500 || collisions.some(Boolean)} onClick={() => action(async () => {
            await clubRequest(`/clubs/${clubId}/athletes/import`, 'POST', { request_id: importId.current, athletes: rows }, token);
            setRows([]); setText(''); await refresh(); setMessage('Спортсмены добавлены');
          })}>Сохранить {rows.length} спортсменов</button>
        </div>}
      </details>
      <button className="ds-ghost p-2 mb-3" disabled={busy} onClick={() => action(refresh)}>Обновить список</button>
      <div className="space-y-3 max-h-96 overflow-auto">
        {athletes.length === 0 && <p>Список пока пуст. Добавьте имена выше.</p>}
        {athletes.map(p => <div key={p.id} className="ds-metric p-3">
          <div className="flex flex-wrap items-center gap-3"><strong>{p.display_name}</strong>{p.label && <span>{p.label}</span>}
            <span className="text-chalk-dim">{p.status === 'pending' ? 'Новый участник' : p.status === 'archived' ? 'В архиве' : ''}</span>
            <button className="ds-ghost p-2" disabled={busy} onClick={() => setEdit({ id: p.id, display_name: p.display_name, label: p.label })}>Изменить</button>
            {p.status === 'pending' && <button className="ds-ghost p-2" disabled={busy} onClick={() => action(async () => { await clubRequest(`/clubs/${clubId}/athletes/${p.id}`, 'PATCH', { status: 'active' }, token); await refresh(); })}>Подтвердить</button>}
            <button className="ds-ghost p-2" disabled={busy} onClick={() => action(async () => { await clubRequest(`/clubs/${clubId}/athletes/${p.id}`, 'PATCH', { status: p.status === 'archived' ? 'active' : 'archived' }, token); await refresh(); })}>{p.status === 'archived' ? 'Вернуть' : 'В архив'}</button>
            {p.has_device && <button className="ds-ghost p-2" disabled={busy} onClick={() => {
              if (window.confirm(`Сбросить привязку ${p.display_name}? Старый телефон потеряет доступ. Новый вход выполните вместе со спортсменом.`)) action(async () => {
                await clubRequest(`/clubs/${clubId}/athletes/${p.id}/devices/reset`, 'POST', undefined, token); await refresh();
              });
            }}>Сменить телефон</button>}
          </div>
          {edit?.id === p.id && <div className="flex flex-wrap gap-2 mt-3">
            <input aria-label="Новое имя" className="ds-input p-2" maxLength={100} value={edit.display_name} onChange={e => setEdit({ ...edit, display_name: e.target.value })} />
            <input aria-label="Новая подпись" className="ds-input p-2" maxLength={60} value={edit.label} onChange={e => setEdit({ ...edit, label: e.target.value })} />
            <button className="ds-primary p-2" disabled={busy || !edit.display_name.trim()} onClick={() => action(async () => { await clubRequest(`/clubs/${clubId}/athletes/${p.id}`, 'PATCH', { display_name: edit.display_name, label: edit.label }, token); setEdit(null); await refresh(); })}>Сохранить</button>
          </div>}
        </div>)}
      </div>
      {legacy.length > 0 && <details className="mt-4"><summary>Старые записи без имён: {legacy.length}</summary>
        <p>Назначайте имя только при известном соответствии. Автоматического объединения истории нет.</p>
        {legacy.map((item, i) => <div key={item.response_id} className="my-3">Имя не указано — запись {i + 1}, первое появление {new Date(item.first_seen).toLocaleDateString('ru')}
          <button className="ds-ghost p-2 ml-2" onClick={() => setLegacyEdit({ response_id: item.response_id, display_name: '', label: '' })}>Назначить имя</button>
          {legacyEdit?.response_id === item.response_id && <div>
            <input aria-label="Имя старого участника" className="ds-input p-2" value={legacyEdit.display_name} maxLength={100} onChange={e => setLegacyEdit({ ...legacyEdit, display_name: e.target.value })} />
            <button className="ds-primary p-2" disabled={busy || !legacyEdit.display_name.trim()} onClick={() => action(async () => { await clubRequest(`/clubs/${clubId}/legacy-name`, 'POST', legacyEdit, token); setLegacyEdit(null); await refresh(); })}>Назначить</button>
          </div>}
        </div>)}
      </details>}
    </>}
  </section>;
}
