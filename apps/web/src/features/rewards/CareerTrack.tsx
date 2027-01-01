import { useEffect, useState, type CSSProperties } from 'react';
import { api, type CourseStage } from '../../api';
import { usePersonalSummary } from './usePersonalSummary';

const landingY = [88, 81, 79, 75, 72, 68];
const badges = ['post', 'thermometer', 'barometer', 'wind', 'lamp', 'certificate'];
// Six training posts staffed by the station team. These are NPCs, not player portraits.
const staff = ['observer', 'field-worker', 'map-worker', 'shift-worker', 'observer', 'vera'];
const frames = [26, 14, 14, 14, 26, 20];

export function CareerTrack({ open }: { open: (stage?: string) => void }) {
  const { data, error, retry } = usePersonalSummary<CourseStage[]>(api.course);
  const [selected, setSelected] = useState<string>();
  const stage = data?.find(item => item.id === selected) ?? data?.find(item => item.activeId) ??
    data?.find(item => !item.missing.length && !item.done) ?? data?.at(-1);
  const done = data?.filter(item => item.done).length;
  const missing = data?.filter(item => stage?.missing.includes(item.id)) ?? [];
  if (error || (data && !stage)) return <div className="career-track__notice" role="alert">
    <p>Не удалось открыть этапы курса.</p>
    <button className="rewards-button" type="button" onClick={retry}>Обновить этапы</button>
  </div>;
  if (!data || !stage) return <p className="career-track__notice" role="status">Загружаем этапы курса…</p>;

  return <section className="career-track" aria-label="Путь синоптика">
    <div className="career-track__summary">
      <p>Учебный курс КН-01</p>
      <h2>Путь синоптика</h2>
      <p>Пройдено этапов <strong>{done} из {data.length}</strong></p>
      <div className="career-track__meter" aria-hidden="true">
        {data.map(item => <span key={item.id} data-complete={item.done} />)}
      </div>
    </div>
    <div className="career-track__steps" role="group" aria-label="Посмотреть этап курса">
      <svg className="career-track__route" aria-hidden="true" viewBox="0 0 1200 100" preserveAspectRatio="none">
        {landingY.slice(1).map((y,i) => <path key={i}
          data-open={!data[i+1]?.missing.length} d={`M${i*200+100} ${landingY[i]} L${i*200+300} ${y}`}
          vectorEffect="non-scaling-stroke" />)}
      </svg>
      {data.map(item => {
        const index = item.number - 1;
        const status = item.done ? 'Пройден' : item.missing.length ? 'Закрыт' : item.activeId ? 'В работе' : 'Доступен';
        return <div className="career-track__post" key={item.id} style={{
          '--landing': (100-landingY[index])+'%', '--frames': frames[index],
          '--worker': 'url(/hub/characters/r11/' + staff[index] + '-idle.png)',
        } as CSSProperties}>
          <button type="button" aria-label={`Этап ${item.number}. ${item.title}. ${status}`}
            aria-pressed={stage.id === item.id} data-complete={item.done} data-locked={!!item.missing.length}
            onClick={() => setSelected(item.id)}>
            <span className="career-track__sign">
              <img src={'/assets/course-r10/' + badges[index] + '.png'} alt="" width="48" height="48" />
              <span>{item.title}<small>{item.done ? '✓' : item.number} · {status}</small></span>
            </span>
            <span className="career-track__worker" aria-hidden="true" />
          </button>
        </div>;
      })}
    </div>
    <div aria-live="polite" aria-atomic="true" className="career-track__detail">
      <img src={'/assets/course-r10/' + badges[stage.number - 1] + '.png'} alt="" width="72" height="72" />
      <strong>Этап {stage.number} · {stage.title}</strong>
      <p>{missing.length ? 'Сначала пройдите «' + missing[0].title + '».' +
        (missing.length > 1 ? ' Осталось этапов до открытия — ' + missing.length + '.' : '')
        : stage.answered !== null ? `Проверено заданий ${stage.answered} из ${stage.total}.`
        : stage.best !== null ? `Лучший результат — ${stage.best} из ${stage.total}.`
        : stage.minimum ? `Для зачёта нужно ответить верно на ${stage.minimum} из ${stage.total} заданий.`
        : `Доступно заданий — ${stage.total}.`}</p>
    </div>
    <button className="rewards-button" type="button" onClick={() => open(missing.length ? undefined : stage.id)}>
      {missing.length ? 'Открыть карту курса' : stage.activeId ? 'Продолжить этап' : stage.done ? 'Повторить этап' : 'Начать этап'} →
    </button>
  </section>;
}

/** Only a desktop with room for the secondary track needs a course request. */
export function useCareerLayout() {
  const [query] = useState(() => window.matchMedia('(min-width: 1100px) and (min-height: 620px) and (forced-colors: none)'));
  const [visible, setVisible] = useState(query.matches);
  useEffect(() => {
    const update = () => setVisible(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [query]);
  return visible;
}
