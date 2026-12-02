import { draftKey, readDraft } from '../api/checkinDraft';
import { Link } from 'react-router-dom';
import { sessionCredential } from '../api/club';
import PainBodyMap from '../components/PainBodyMap';
import { PainLocation } from '../data/pain';
import ExtendedCheckIn from '../components/ExtendedCheckIn';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { API_BASE_URL } from '../api/baseUrl';
import { getErrorMessage } from '../api/errors';

export const AthletePreCheckIn: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  const key = draftKey(sessionId || '', 'pre');
  const [draft] = useState(() => readDraft(key, { step: 1, sleep: null as number | null, fatigue: null as number | null, stress: null as number | null, pain: null as boolean | null, painLocations: [] as PainLocation[] }));
  const [step, setStep] = useState(draft.step);
  const [sleep, setSleep] = useState<number | null>(draft.sleep);
  const [fatigue, setFatigue] = useState<number | null>(draft.fatigue);
  const [stress, setStress] = useState<number | null>(draft.stress);
  const [pain, setPain] = useState<boolean | null>(draft.pain);
  const [painLocations, setPainLocations] = useState<PainLocation[]>(draft.painLocations);
  const painComplete = pain === false || (pain === true && painLocations.length > 0 && painLocations.every(p => p.severity !== null));

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (key && !success) sessionStorage.setItem(key, JSON.stringify({ step, sleep, fatigue, stress, pain, painLocations }));
  }, [key, success, step, sleep, fatigue, stress, pain, painLocations]);

  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelAdvance = () => {
    if (advanceTimer.current !== null) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
  };
  useEffect(() => cancelAdvance, []);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  const handlePrev = () => {
    cancelAdvance();
    setStep((s) => Math.max(1, s - 1));
  };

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

    if (sleep === null || fatigue === null || stress === null || pain === null) {
      setError('Пожалуйста, ответьте на все вопросы.');
      return;
    }
    if (!painComplete) {
      setError('Выбери места боли и укажи интенсивность для каждого.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/checkin/pre`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          device_token: deviceToken,
          sleep,
          fatigue,
          stress,
          pain,
          pain_locations: pain ? painLocations : [],
        }),
      });

      const data = await response.json().catch(() => ({ error: 'Сервер временно недоступен. Повтори отправку, когда связь восстановится' }));

      if (response.status === 409) { sessionStorage.removeItem(key); setSuccess(true); return; }
      if (!response.ok) {
        throw new Error(data.error || 'Ошибка при отправке данных');
      }

      sessionStorage.removeItem(key); setSuccess(true);

    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Произошла непредвиденная ошибка'));
    } finally {
      setLoading(false);
    }
  };

  const renderScaleButtons = (currentValue: number | null, setValue: (v: number) => void) => {
    return (
      <div className="flex justify-between gap-2 w-full max-w-sm mx-auto mt-8">
        {[1, 2, 3, 4, 5].map((val) => (
              <button
            key={val}
            type="button"
            aria-pressed={currentValue === val}
            disabled={loading}
            onClick={() => {
              setValue(val);
              cancelAdvance();
              const answeredStep = step;
              advanceTimer.current = setTimeout(() => {
                advanceTimer.current = null;
                setStep((current) => current === answeredStep ? Math.min(4, current + 1) : current);
              }, 300);
            }}
            className={`ds-scale flex items-center justify-center
              ${currentValue === val
                ? 'ds-scale-active'
                : ''
              }`}
          >
            {val}
          </button>
                ))}
              </div>
  );
  };

  if (success) {
    return (
      <div className="ds-page checkin-screen checkin-result items-center justify-center text-center">
        <div className="w-20 h-20 bg-flag-ok text-ink rounded-full flex items-center justify-center mb-6 text-4xl">✓</div>
        <ExtendedCheckIn sessionId={sessionId!} phase="pre" onDone={() => navigate(`/post-checkin/${sessionId}`)} />
        <h1 className="text-3xl text-chalk font-display mb-2">Отлично!</h1>
        <p className="text-chalk-dim">Хорошей тренировки. Возвращайтесь после нее.</p>
      </div>
    );
  }

  return (
    <div className="ds-page checkin-screen">
      <p className="checkin-progress text-center text-chalk-dim" aria-live="polite">Шаг {step} из 4</p>

      <div className="checkin-content">
        {error && (
          <div role="alert" className="ds-error mb-6 p-4 text-sm text-center">
            {error}
            <Link className="ds-ghost p-3 block" to={`/register-athlete?session_id=${encodeURIComponent(sessionId || '')}`}>Повторить вход и продолжить</Link>
          </div>
        )}

        {step === 1 && (
          <div className="animate-fade-in text-center">
            <h2 className="text-3xl font-display text-chalk mb-4">Качество сна?</h2>
            <p className="text-chalk-dim mb-8">Качество сна: 1 — отлично, 5 — очень плохо</p>
            {renderScaleButtons(sleep, setSleep)}
          </div>
        )}

        {step === 2 && (
          <div className="animate-fade-in text-center">
            <h2 className="text-3xl font-display text-chalk mb-4">Насколько ты устал(а)?</h2>
            <p className="text-chalk-dim mb-8">1 - Свежий, 5 - Выбитый из сил</p>
            {renderScaleButtons(fatigue, setFatigue)}
          </div>
        )}

        {step === 3 && (
          <div className="animate-fade-in text-center">
            <h2 className="text-3xl font-display text-chalk mb-4">Уровень стресса?</h2>
            <p className="text-chalk-dim mb-8">1 - Спокоен, 5 - Сильный стресс</p>
            {renderScaleButtons(stress, setStress)}
          </div>
        )}

        {step === 4 && (
          <div className="animate-fade-in text-center">
            <h2 className="text-3xl font-display text-chalk mb-6">Есть ли боль?</h2>
            <div className="flex flex-col space-y-4 max-w-xs mx-auto">
              <button
                disabled={loading}
                aria-pressed={pain === false}
                onClick={() => { setPain(false); setPainLocations([]); }}
                className={`ds-ghost py-4 px-6 text-lg
                  ${pain === false ? 'pain-region-selected' : ''}`}
              >
                Нет боли
              </button>
              <button
                disabled={loading}
                aria-pressed={pain === true}
                onClick={() => setPain(true)}
                className={`ds-ghost py-4 px-6 text-lg
                  ${pain === true ? 'pain-region-selected' : ''}`}
              >
                Да, есть боль
              </button>
            </div>
            {pain && <PainBodyMap value={painLocations} onChange={setPainLocations} disabled={loading} />}
          </div>
        )}
      </div>

      <div className="checkin-actions" aria-label="Действия опроса">
        <button
          onClick={handlePrev}
          disabled={step === 1 || loading}
          className="ds-ghost px-5 text-chalk-dim disabled:opacity-0"
        >
          Назад
        </button>

        {step === 4 && (
          <button
            onClick={handleSubmit}
            disabled={!painComplete || loading}
            className="ds-primary py-4 px-8"
          >
            {loading ? 'Отправка...' : 'Отправить'}
          </button>
        )}
      </div>
    </div>
  );
};

export default AthletePreCheckIn;
