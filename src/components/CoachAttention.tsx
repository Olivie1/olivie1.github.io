import { AthleteLoad, AthleteLoadResult } from './TrainingLoad';

export interface AttentionSnapshot {
  session_id: string;
  rule_version: string;
  timezone: string;
  created_at: string;
  legacy_roster: boolean;
  counts: { arrived: number; flagged: number; expected: number; missing_pre: number; missing_post: number };
  summary: string;
  summary_note: string;
  cards: {
    id: string; display_name: string; label: string; profile_status: string | null;
    wellbeing_color?: 'red' | 'yellow' | 'green' | 'gray';
    color: 'red' | 'yellow' | 'green' | 'gray'; reason: string; notice: string | null;
    registered: boolean; pre_completed: boolean; post_completed: boolean;
    baseline: Record<string, { count: number; median: number | null }>;
    training_load: AthleteLoad;
  }[];
}
const status = { red: 'Высокий флаг', yellow: 'Флаг внимания', green: 'Без флагов', gray: 'Нет данных' };

export default function CoachAttention({ data, phase, onPhaseChange, closed }: {
  data: AttentionSnapshot; phase: 'pre' | 'post'; onPhaseChange: (phase: 'pre' | 'post') => void; closed: boolean;
}) {
  const order = { red: 0, yellow: 1, gray: 2, green: 3 };
  const cards = data.cards.map(original => {
    const card = { ...original, color: original.wellbeing_color || original.color };
    if (card.color === 'green' && !(phase === 'pre' ? card.pre_completed : card.post_completed)) {
      card.color = 'gray';
      card.reason = phase === 'post' ? 'Нет ответа после тренировки, по заполненному самочувствию флагов нет.' : 'Нет заполненного опроса самочувствия.';
    }
    return card;
  }).sort((a, b) => order[a.color] - order[b.color] || a.display_name.localeCompare(b.display_name, 'ru') || a.label.localeCompare(b.label, 'ru') || a.id.localeCompare(b.id));
  return <section aria-label="Светофор спортсменов" className="mb-6">
    <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
      <h2 className="text-2xl">Кому нужно внимание</h2>
      <p className="text-sm text-chalk-dim">{closed ? 'Снимок при завершении' : `Обновлено ${new Date(data.created_at + 'Z').toLocaleTimeString('ru', { timeZone: data.timezone })} · каждые 5 секунд`}</p>
    </div>
    <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-4" aria-label="Счётчики тренировки">
      {([{ label: 'Пришли', count: data.counts.arrived }, { label: 'С флагом', count: data.counts.flagged },
        { label: 'Не заполнили', count: phase === 'pre' ? data.counts.missing_pre : data.counts.missing_post }]).map(metric =>
        <div className="ds-card p-3 sm:p-5 text-center" key={metric.label} aria-label={`${metric.label}: ${metric.count}`}>
          <div className="ds-metric-value text-3xl sm:text-4xl mb-1">{metric.count}</div><div className="text-sm text-chalk-dim">{metric.label}</div>
        </div>)}
    </div>
    <div className="flex flex-wrap gap-2 mb-3" aria-label="Этап опроса">
      <button className={`ds-ghost ${phase === 'pre' ? 'attention-phase-selected' : ''}`} aria-pressed={phase === 'pre'} onClick={() => onPhaseChange('pre')}>До тренировки</button>
      <button className={`ds-ghost ${phase === 'post' ? 'attention-phase-selected' : ''}`} aria-pressed={phase === 'post'} onClick={() => onPhaseChange('post')}>После тренировки</button>
    </div>
    <p className="text-sm text-chalk-dim mb-4">«Пришли» — отметились по QR. «Не заполнили» — {phase === 'pre' ? 'ожидаются ответы о самочувствии' : 'ожидается RPE'} от состава тренировки.</p>
    {data.legacy_roster && <p className="text-sm text-chalk-dim mb-4">У старой сессии нет именного состава: пропуски считаются только среди отметившихся.</p>}
    <div className="ds-card p-4 sm:p-5 mb-5" aria-label="Текстовая сводка">
      <p className="text-lg">{data.summary}</p>
      <p className="text-sm text-chalk-dim mt-2">{data.summary_note}</p>
    </div>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="Карточки спортсменов">
      {cards.map(card => <article key={card.id} className={`ds-card p-4 sm:p-5 attention-card attention-card-${card.color}`} aria-label={`${card.display_name}: ${status[card.color]}`}>
        <div className="flex flex-wrap justify-between gap-2 mb-2"><h3 className="text-xl font-semibold">{card.display_name} {card.label}</h3>
          <span className="flex items-center gap-2 text-sm"><span aria-hidden="true" className={`attention-dot attention-dot-${card.color}`} />{status[card.color]}</span></div>
        <p className="mb-2">{card.reason}</p>
        {card.notice && <p className="text-sm mb-3">{card.notice}</p>}
        {card.profile_status === 'pending' && <p className="text-sm text-chalk-dim mb-2">Новый участник — подтвердите имя в списке клуба</p>}
        {!card.registered && <p className="text-sm text-chalk-dim">Пока не отметился по QR</p>}
        {card.registered && !card.pre_completed && <p className="text-sm text-chalk-dim">Ждём самочувствие</p>}
        {(phase === 'post' || card.post_completed) && <AthleteLoadResult load={card.training_load} />}
        <details className="mt-3 text-sm text-chalk-dim"><summary className="cursor-pointer">Личная база и статус</summary>
          <p>Самочувствие: {card.pre_completed ? 'заполнено' : 'нет ответа'}. После тренировки: {card.post_completed ? 'заполнено' : 'нет ответа'}.</p>
          {Object.entries(card.baseline).map(([metric, base]) => <p key={metric}>{({ sleep: 'Сон', fatigue: 'Усталость', stress: 'Стресс' } as Record<string, string>)[metric]}: {base.median === null ? `${base.count} из 5 записей для сравнения` : `обычно ${base.median}/5 по ${base.count} предыдущим записям`}.</p>)}
        </details>
      </article>)}
    </div>
    {data.cards.length === 0 && <p className="ds-card p-5 text-chalk-dim">В составе пока нет спортсменов.</p>}
    <details className="mt-5 text-sm text-chalk-dim"><summary className="cursor-pointer">Как появляются флаги</summary>
      <p className="mt-2">Боль — жёлтый флаг, интенсивность 3/3 — красный. Усталость или стресс 4/5 — жёлтый, 5/5 — красный. Качество сна 4–5/5 — жёлтый (1 — хороший сон, 5 — плохой).</p>
      <p>После пяти предыдущих сопоставимых ответов значение на 2 пункта хуже личной медианы даёт жёлтый флаг. Используются до 10 последних записей по каждому показателю. Текущий ответ в базу не входит.</p>
      <p>Флаги помогают уточнить самочувствие. Они не являются диагнозом или рекомендацией по нагрузке.</p>
    </details>
  </section>;
}
