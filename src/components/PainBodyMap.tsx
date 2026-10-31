import { ReactNode, useState } from 'react';
import { PainLocation, PainRegion, painLabel, painRegions } from '../data/pain';

interface Props {
  value: PainLocation[];
  onChange: (value: PainLocation[]) => void;
  disabled?: boolean;
}

export default function PainBodyMap({ value, onChange, disabled = false }: Props) {
  const [view, setView] = useState<'front' | 'back'>('front');
  function toggle(region: PainRegion) {
    if (disabled) return;
    onChange(value.some(item => item.region === region)
      ? value.filter(item => item.region !== region) : [...value, { region, severity: null }]);
  }
  function area(region: PainRegion, children: ReactNode) {
    const active = value.some(item => item.region === region);
    return <g role="button" tabIndex={disabled ? -1 : 0} aria-label={`На схеме: ${painLabel(region)}`} aria-pressed={active} aria-disabled={disabled}
      className={`pain-body-area ${active ? 'pain-body-area-selected' : ''}`}
      onClick={() => toggle(region)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(region); } }}>
      <title>{painLabel(region)}</title>{children}
    </g>;
  }
  return <section className="mt-6 text-left" aria-label="Места и интенсивность боли">
    <p className="text-center mb-3">Где болит? Выбери одно или несколько мест на схеме или в списке.</p>
    <div className="flex justify-center gap-2 mb-3" aria-label="Вид схемы">
      <button type="button" className={`ds-ghost p-3 ${view === 'front' ? 'pain-view-selected' : ''}`} aria-pressed={view === 'front'} disabled={disabled} onClick={() => setView('front')}>Спереди</button>
      <button type="button" className={`ds-ghost p-3 ${view === 'back' ? 'pain-view-selected' : ''}`} aria-pressed={view === 'back'} disabled={disabled} onClick={() => setView('back')}>Сзади</button>
    </div>
    <svg viewBox="0 0 220 410" className="block mx-auto w-full max-w-64" role="group" aria-label={`Схема тела ${view === 'front' ? 'спереди' : 'сзади'}`}>
      <path d="M86 85 L134 85 L145 170 L139 205 L81 205 L75 170 Z" fill="var(--panel)" stroke="var(--chalk-dim)" strokeWidth="2" />
      {area('head_neck', <><ellipse cx="110" cy="38" rx="25" ry="30" /><rect x="97" y="66" width="26" height="19" rx="6" /></>)}
      {area('shoulder', <><path d="M83 84 Q61 78 54 105 L46 133 L69 140 L86 105 Z" /><path d="M137 84 Q159 78 166 105 L174 133 L151 140 L134 105 Z" /></>)}
      {area('elbow', <><rect x="41" y="135" width="27" height="38" rx="12" /><rect x="152" y="135" width="27" height="38" rx="12" /></>)}
      <path d="M43 176 L63 179 L55 205 L33 200 Z M157 179 L177 176 L187 200 L165 205 Z" fill="var(--panel)" stroke="var(--chalk-dim)" strokeWidth="2" />
      {area('wrist', <><ellipse cx="39" cy="219" rx="15" ry="19" transform="rotate(15 39 219)" /><ellipse cx="181" cy="219" rx="15" ry="19" transform="rotate(-15 181 219)" /></>)}
      {view === 'back' && area('back', <path d="M91 90 L129 90 L137 167 L130 193 L90 193 L83 167 Z" />)}
      {area('hip', <><path d="M81 209 L108 209 L104 268 L77 268 L74 235 Z" /><path d="M112 209 L139 209 L146 235 L143 268 L116 268 Z" /></>)}
      {area('knee', <><rect x="76" y="272" width="29" height="30" rx="11" /><rect x="115" y="272" width="29" height="30" rx="11" /></>)}
      {area('shin', <><path d="M77 306 L104 306 L99 367 L79 367 Z" /><path d="M116 306 L143 306 L141 367 L121 367 Z" /></>)}
      {area('foot', <><path d="M79 371 L99 371 L99 393 Q69 408 65 394 Z" /><path d="M121 371 L141 371 L155 394 Q151 408 121 393 Z" /></>)}
    </svg>
    <div className="grid grid-cols-2 gap-2 mt-4" aria-label="Список областей тела">
      {painRegions.map(region => <button key={region.id} type="button" aria-label={`Область: ${region.label}`} aria-pressed={value.some(p => p.region === region.id)}
        className={`ds-ghost p-3 ${value.some(p => p.region === region.id) ? 'pain-region-selected' : ''}`} disabled={disabled}
        onClick={() => { toggle(region.id); if (region.id === 'back') setView('back'); }}>{region.label}</button>)}
    </div>
    {value.length === 0 && <p className="text-chalk-dim mt-4">Выбери место боли, затем укажи интенсивность.</p>}
    <div className="space-y-4 mt-5" aria-live="polite">
      {value.map(item => <fieldset key={item.region} className="ds-card p-4" disabled={disabled}>
        <legend className="px-2 font-semibold">{painLabel(item.region)} — интенсивность боли</legend>
        <div className="grid grid-cols-3 gap-2 mt-2">
          {([{ number: 1, text: 'Слабая' }, { number: 2, text: 'Умеренная' }, { number: 3, text: 'Сильная' }] as const).map(option =>
            <label key={option.number} className={`ds-ghost p-2 text-center cursor-pointer ${item.severity === option.number ? 'pain-choice-selected' : ''}`}>
              <input type="radio" name={`pain-${item.region}`} value={option.number} aria-label={`${painLabel(item.region)}: ${option.number} — ${option.text.toLowerCase()}`}
                checked={item.severity === option.number} onChange={() => onChange(value.map(p => p.region === item.region ? { ...p, severity: option.number } : p))} />
              <span className="block">{option.number} — {option.text}</span>
            </label>)}
        </div>
        <button type="button" className="ds-ghost p-2 mt-3" aria-label={`Убрать: ${painLabel(item.region)}`} onClick={() => toggle(item.region)}>Убрать место</button>
      </fieldset>)}
    </div>
  </section>;
}
