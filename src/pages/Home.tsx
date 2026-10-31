import { useNavigate } from 'react-router-dom';

export default function Home() {
  const navigate = useNavigate();
  const coachToken = localStorage.getItem('coach_token');

  return (
    <div className="ds-page">
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-20 text-center">
        <div className="text-6xl mb-6" aria-hidden="true">⚡</div>
        <h1 className="text-4xl sm:text-5xl font-display text-chalk mb-4">Recovery App</h1>
        <p className="text-xl text-chalk-dim mb-8 max-w-2xl mx-auto">
          Видеть, кто из спортсменов сегодня не в форме, за 30 секунд
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <button onClick={() => navigate(coachToken ? '/dashboard' : '/coach-login')} className="ds-primary px-8 py-4 text-lg">
            {coachToken ? 'Кабинет тренера' : 'Вход для тренера'}
          </button>
          <a href="#athlete-entry" className="ds-ghost inline-block px-8 py-4 text-lg">Я спортсмен</a>
        </div>
      </section>

      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <div className="ds-card p-6 sm:p-8">
          <h2 className="text-2xl font-display text-chalk mb-6">Как это работает</h2>
          <ol className="space-y-6">
            {[
              { title: 'Тренер запускает тренировку', text: 'Создаёт список клуба, выбирает участников и показывает QR-код.' },
              { title: 'Спортсмены отмечают самочувствие', text: 'Выбирают своё имя и отвечают про сон, усталость, стресс и боль. После тренировки отмечают, насколько было тяжело.' },
              { title: 'Тренер видит, кому нужно внимание', text: 'Карточки с флагами находятся сверху. Рядом с именем — цвет и причина, ниже — сводка команды.' },
            ].map((step, index) => (
              <li key={step.title} className="flex gap-4">
                <span className="flex-shrink-0 flex items-center justify-center h-10 w-10 rounded-full bg-rope text-ink font-bold" aria-hidden="true">{index + 1}</span>
                <div><h3 className="font-semibold text-lg">{step.title}</h3><p className="text-chalk-dim mt-1">{step.text}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="athlete-entry" className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 scroll-mt-6" aria-labelledby="athlete-entry-title">
        <div className="ds-card p-6 sm:p-8">
          <h2 id="athlete-entry-title" className="text-2xl mb-3">Вход спортсмена</h2>
          <p className="text-chalk-dim">Попроси тренера показать QR-код текущей тренировки и отсканируй его камерой телефона. Откроется список, в котором можно выбрать своё имя.</p>
          <p className="text-chalk-dim mt-3">Если твоего имени нет, нажми «Меня нет в списке» на странице входа.</p>
        </div>
      </section>

      <footer className="border-t ds-divider py-6 px-4 text-center text-sm text-chalk-dim">
        Recovery App — самочувствие команды перед тренировкой
      </footer>
    </div>
  );
}
