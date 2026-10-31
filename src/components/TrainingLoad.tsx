import { useEffect, useState } from 'react';
import { clubRequest } from '../api/club';
import { getErrorMessage } from '../api/errors';

export interface LoadPlan {
  planned_duration_minutes: number;
  duration_minutes: number;
  planned_rpe: number;
  planned_load: number;
}
export interface AthleteLoad {
  response_id?: string;
  display_name?: string;
  label?: string;
  rpe: number | null;
  planned_load: number | null;
  actual_load: number | null;
  difference: number | null;
  difference_percent: number | null;
}
export interface LoadSummary {
  plan: LoadPlan;
  athletes: AthleteLoad[];
  answered: number;
  registered: number;
  average_actual_load: number | null;
}
const number = (value: number) => value.toLocaleString('ru', { maximumFractionDigits: 1 });
const signed = (value: number) => `${value > 0 ? '+' : ''}${number(value)}`;

export function AthleteLoadResult({ load }: { load?: AthleteLoad }) {
  if (!load || load.rpe === null) return <p className="text-chalk-dim">Нет ответа после тренировки</p>;
  return <div className="text-sm">
    <p>RPE: {number(load.rpe)}</p>
    {load.actual_load === null ? <p className="text-chalk-dim">План нагрузки не задан</p> : <>
      <p>Нагрузка: {number(load.actual_load)} усл. ед. · план {number(load.planned_load!)}</p>
      <p>Расхождение: {signed(load.difference!)} ({signed(load.difference_percent!)}%)</p>
    </>}
  </div>;
}

export function TrainingLoadEditor({ plan, sessionId, token, onChange }: {
  plan: LoadPlan; sessionId: string; token: string; onChange: (plan: LoadPlan) => void;
}) {
  const [duration, setDuration] = useState(String(plan.duration_minutes));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setDuration(String(plan.duration_minutes)); setError(''); }, [sessionId, plan.duration_minutes]);
  const valid = Number.isInteger(Number(duration)) && Number(duration) >= 1 && Number(duration) <= 1440;
  async function save() {
    if (busy || !valid) return;
    setBusy(true); setError('');
    try {
      onChange(await clubRequest<LoadPlan>(`/sessions/${sessionId}/load`, 'PATCH', { duration_minutes: Number(duration) }, token));
    } catch (e) { setError(getErrorMessage(e, 'Не удалось изменить длительность')); }
    finally { setBusy(false); }
  }
  return <section className="ds-card p-6 mb-6" aria-label="Нагрузка тренировки">
    <h2 className="text-xl mb-2">Нагрузка тренировки</h2>
    <p>План: {plan.planned_duration_minutes} мин × RPE {number(plan.planned_rpe)} = {number(plan.planned_load)} усл. ед.</p>
    <p className="text-chalk-dim mb-3">Фактическая нагрузка каждого спортсмена — его RPE × фактические минуты.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label>Фактическая длительность, мин<input aria-label="Фактическая длительность, мин" className="ds-input p-3" type="number" min={1} max={1440} step={1} value={duration} disabled={busy} onChange={e => setDuration(e.target.value)} /></label>
      <button className="ds-ghost p-3" disabled={busy || !valid || Number(duration) === plan.duration_minutes} onClick={save}>{busy ? 'Сохранение…' : 'Сохранить длительность'}</button>
    </div>
    {error && <p role="alert" className="ds-error p-3 mt-3">{error}</p>}
  </section>;
}

export function TrainingLoadSummary({ summary }: { summary: LoadSummary }) {
  return <section className="mt-6" aria-label="Итоги нагрузки">
    <h3 className="text-xl mb-3">Нагрузка тренировки</h3>
    <p>План: {summary.plan.planned_duration_minutes} мин × RPE {number(summary.plan.planned_rpe)} = {number(summary.plan.planned_load)} усл. ед.</p>
    <p>Фактическая длительность: {summary.plan.duration_minutes} мин. Ответили: {summary.answered} из {summary.registered}.</p>
    {summary.average_actual_load !== null && <p>Средняя нагрузка по ответившим: {number(summary.average_actual_load)} усл. ед.</p>}
    <div className="space-y-3 mt-4">{summary.athletes.map(p => <div key={p.response_id} className="ds-metric p-3"><strong>{p.display_name} {p.label}</strong><AthleteLoadResult load={p} /></div>)}</div>
  </section>;
}
