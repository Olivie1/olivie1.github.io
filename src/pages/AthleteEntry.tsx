import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function AthleteEntry() {
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  function open(event: React.FormEvent) {
    event.preventDefault();
    try {
      const url = new URL(link.trim(), window.location.origin);
      if (url.origin !== window.location.origin || url.pathname !== '/register-athlete' || !url.searchParams.get('session_id')) throw new Error();
      navigate(url.pathname + url.search);
    } catch { setError('Вставьте ссылку на тренировку этого приложения, полученную от тренера'); }
  }
  return <div className="ds-card max-w-lg mx-auto p-6 my-8"><h1 className="text-3xl mb-4">Вход ученика</h1><p className="mb-4">Отсканируй QR текущей тренировки камерой телефона или вставь ссылку от тренера.</p><form onSubmit={open}><label>Ссылка на тренировку<input className="ds-input p-3 my-3" value={link} onChange={e => setLink(e.target.value)} required /></label>{error && <p role="alert">{error}</p>}<button className="ds-primary p-3" type="submit">Открыть тренировку</button></form></div>;
}
