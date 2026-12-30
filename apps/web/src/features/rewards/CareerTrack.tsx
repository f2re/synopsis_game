import { Fragment, useEffect, useState } from 'react';
import { api, type CourseStage } from '../../api';
import { usePersonalSummary } from './usePersonalSummary';

const badges = ['post', 'thermometer', 'barometer', 'wind', 'lamp', 'certificate'];

function Stages({ open }: { open: () => void }) {
  const { data, error, retry } = usePersonalSummary<CourseStage[]>(api.course);
  const [selected, setSelected] = useState<string>();
  const stage = data?.find(item => item.id === selected) ?? data?.find(item => item.activeId) ??
    data?.find(item => !item.missing.length && !item.done) ?? data?.at(-1);
  const done = data?.filter(item => item.done).length;
  const missing = data?.filter(item => stage?.missing.includes(item.id)) ?? [];
  return <section className="career-track" aria-label="Путь синоптика">
    <h2>Путь синоптика</h2>
    {error || (data && !stage) ? <div role="alert"><p>Не удалось открыть этапы курса.</p>
      <button className="rewards-button" type="button" onClick={retry}>Обновить этапы</button></div>
      : !data || !stage ? <p role="status">Загружаем этапы курса…</p> :
      <>
        <p>Курс КН-01 · пройдено {done} из {data.length}</p>
        <div className="career-track__steps" role="group" aria-label="Посмотреть этап курса">
          {data.map((item, index) => <Fragment key={item.id}>
            {index > 0 && <i aria-hidden="true" className="career-track__link" data-reached={!item.missing.length} />}
            <button type="button" className="rewards-button"
            aria-label={`Этап ${item.number}. ${item.title}. ${item.done ? 'Пройден' : item.missing.length ? 'Закрыт' : 'Доступен'}`}
            aria-pressed={stage.id === item.id} data-complete={item.done} data-locked={!!item.missing.length}
            onClick={() => setSelected(item.id)}>
            <img src={'/assets/course-r10/' + badges[item.number - 1] + '.png'} alt="" width="48" height="48" />
            <span>{item.done ? '✓' : item.number}</span>
          </button></Fragment>)}
        </div>
        <div aria-live="polite" aria-atomic="true" className="career-track__detail">
          <strong>{stage.number} · {stage.title}</strong>
          <p>{missing.length ? 'Сначала пройдите ' + missing.map(item => '«' + item.title + '»').join(', ') + '.'
            : stage.answered !== null ? `Проверено заданий ${stage.answered} из ${stage.total}.`
            : stage.best !== null ? `Лучший результат — ${stage.best} из ${stage.total}.`
            : stage.minimum ? `Для зачёта нужно ответить верно на ${stage.minimum} из ${stage.total} заданий.`
            : `Доступно заданий — ${stage.total}.`}</p>
        </div>
        <button className="rewards-button" type="button" onClick={open}>Открыть карту курса →</button>
      </>}
  </section>;
}

/** Only a desktop with room for the secondary track needs a course request. */
export function CareerTrack({ open }: { open: () => void }) {
  const [query] = useState(() => window.matchMedia('(min-width: 1100px) and (min-height: 620px) and (forced-colors: none)'));
  const [visible, setVisible] = useState(query.matches);
  useEffect(() => {
    const update = () => setVisible(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [query]);
  return visible ? <Stages open={open} /> : null;
}
