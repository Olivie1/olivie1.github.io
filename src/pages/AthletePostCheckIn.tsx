import { draftKey, readDraft } from '../api/checkinDraft';
import { Link } from 'react-router-dom';
import { sessionCredential } from '../api/club';
import ExtendedCheckIn from '../components/ExtendedCheckIn';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { API_BASE_URL } from '../api/baseUrl';
import { getErrorMessage } from '../api/errors';

export const AthletePostCheckIn: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  const [basicSaved, setBasicSaved] = useState(false);
  const key = draftKey(sessionId || '', 'post');
  const [rpe, setRpe] = useState<number | null>(() => readDraft(key, null));
  useEffect(() => { if (key && !basicSaved) sessionStorage.setItem(key, JSON.stringify(rpe)); }, [key, rpe, basicSaved]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (loading) return;
    const deviceToken = sessionCredential(sessionId || '');
    
    if (!deviceToken) {
      setError('Устройство не авторизовано. Вернитесь на страницу входа.');
      return;
    }

    if (!sessionId) {
      setError('Сессия не найдена.');
      return;
    }

    if (rpe === null) {
      setError('Пожалуйста, выберите уровень нагрузки.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/checkin/post`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          device_token: deviceToken,
          rpe: rpe,
        }),
      });

      const data = await response.json().catch(() => ({ error: 'Сервер временно недоступен. Повтори отправку, когда связь восстановится' }));

      if (response.status === 409) { sessionStorage.removeItem(key); setBasicSaved(true); return; }
      if (!response.ok) {
        throw new Error(data.error || 'Ошибка при отправке данных');
      }

      sessionStorage.removeItem(key); setBasicSaved(true);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Произошла непредвиденная ошибка'));
    } finally {
      setLoading(false);
    }
  };

  if (basicSaved) return <div className="checkin-screen checkin-result"><ExtendedCheckIn sessionId={sessionId!} phase="post" onDone={() => navigate('/success')} /></div>;

  return (
    <div className="ds-page checkin-screen">
      <div className="checkin-content text-center">
        {error && (
          <div role="alert" className="ds-error mb-6 p-4 text-sm text-center">
            {error}
            <Link className="ds-ghost p-3 block" to={`/register-athlete?session_id=${encodeURIComponent(sessionId || '')}`}>Повторить вход и продолжить</Link>
          </div>
        )}

        <h2 className="text-3xl font-display text-chalk mb-4">Насколько тебе было тяжело?</h2>
        <p className="text-chalk-dim mb-6">Выбери число от 1 до 10</p>
        
        <div className="grid grid-cols-5 gap-x-2 gap-y-3 justify-items-center w-full max-w-sm mx-auto mb-6">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => (
            <button
              key={val}
              aria-pressed={rpe === val}
              aria-label={`${val} — ${val <= 2 ? 'очень легко' : val <= 4 ? 'легко' : val <= 6 ? 'умеренно' : val <= 8 ? 'тяжело' : val === 9 ? 'очень тяжело' : 'предел'}`}
              disabled={loading}
              onClick={() => setRpe(val)}
              className={`ds-scale flex items-center justify-center
                ${rpe === val 
                  ? 'ds-scale-active' 
                  : ''
                }`}
            >
              {val}
            </button>
          ))}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-left mb-5" aria-label="Подписи шкалы RPE">
          <div><dt className="font-semibold">1–2</dt><dd>Очень легко</dd></div>
          <div><dt className="font-semibold">3–4</dt><dd>Легко</dd></div>
          <div><dt className="font-semibold">5–6</dt><dd>Умеренно</dd></div>
          <div><dt className="font-semibold">7–8</dt><dd>Тяжело</dd></div>
          <div><dt className="font-semibold">9</dt><dd>Очень тяжело</dd></div>
          <div><dt className="font-semibold">10</dt><dd>Предел</dd></div>
        </dl>
        <p className="text-chalk-dim mb-6">Это не оценка тренера</p>
      </div>
      <div className="checkin-actions" aria-label="Действия опроса">
        <button
          onClick={handleSubmit}
          disabled={rpe === null || loading}
          className="ds-primary py-4 px-8 w-full"
        >
          {loading ? 'Отправка...' : 'Отправить'}
        </button>
      </div>
    </div>
  );
};

export default AthletePostCheckIn;
