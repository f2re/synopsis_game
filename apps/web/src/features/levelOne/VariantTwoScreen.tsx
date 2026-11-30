import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type LevelOneLobby, type LevelOneReview, type LevelOneSession, type SessionUser, type ShiftTask, type StationPlotPayload, type StationBoardPayload } from '../../api';
import { GAME_MARK } from '../../brand';
import { StationPlotTask } from '../shift/StationPlotTask';
import { StationBoardTask } from '../shift/StationBoardTask';
import { WorkroomBackdrop } from '../shift/WorkroomBackdrop';
import { levelOneNumber } from './levelOneModel';
import './levelOne.css';
import './variantTwo.css';

interface Props { user: SessionUser; onExit: () => void }
type Checked = { task: ShiftTask; review: LevelOneReview };

function Stage({ index }: { index: number }) {
  const name = index <= 6 ? 'Дешифровка' : index <= 11 ? 'Кодирование' : 'Построение пуансона';
  return <span className="variant-two-stage">{name}</span>;
}

/**
 * Interactive draft-only second route. The client never receives answer keys
 * before submitting: all correctness, persistence and result review are server owned.
 */
export function VariantTwoScreen({ user, onExit }: Props) {
  const [lobby, setLobby] = useState<LevelOneLobby | null>(null);
  const [session, setSession] = useState<LevelOneSession | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [numeric, setNumeric] = useState('');
  const [choiceIndex, setChoiceIndex] = useState<number | null>(null);
  const [placements, setPlacements] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState<{ explanation: string; sources: Array<{ sourceId: string; title: string; locator: string }> } | null>(null);
  const requestId = useRef<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    api.variantTwoLobby(controller.signal).then(result => {
      if (!active) return;
      setLobby(result); setSession(result.session);
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Не удалось получить миссию'); });
    return () => { active = false; controller.abort(); };
  }, [user.id]);

  function adopt(next: LevelOneSession) {
    setSession(next); setChecked(null); setNumeric(''); setChoiceIndex(null); setPlacements({}); setReference(null);
  }

  async function start() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    requestId.current ??= crypto.randomUUID();
    try {
      const result = await api.startVariantTwo(requestId.current);
      adopt(result);
      requestId.current = null;
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось начать миссию'); }
    finally { setBusy(false); inFlight.current = false; }
  }

  const task = checked?.task ?? session?.task ?? null;
  const kind = task?.response.kind;
  const isPlot = kind === 'stationPlot' || kind === 'stationBoard';
  const parsed = levelOneNumber(numeric);
  const canSend = Boolean(task && !checked && !busy && (kind === 'numeric' && parsed !== null
    || kind === 'choice' && choiceIndex !== null
    || isPlot && task.payload?.observations?.length === Object.keys(placements).length));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session || !task || !canSend || inFlight.current) return;
    const answer = kind === 'numeric' ? { value: parsed } : kind === 'choice' ? { choiceIndex } : { placements };
    inFlight.current = true; setBusy(true); setError('');
    try {
      const result = await api.submitVariantTwoAnswer(session.id, task.instanceId, answer);
      const review = result.session.review.find(item => item.instanceId === task.instanceId);
      if (!review) throw new Error('Сервер не вернул сохранённый разбор ответа');
      setSession(result.session);
      setChecked({ task, review });
      setReference(null);
    } catch (reason) {
      // Re-read the canonical server state after a lost response: never invent correctness.
      try {
        const recovered = await api.variantTwoSession(session.id);
        const review = recovered.review.find(item => item.instanceId === task.instanceId);
        setSession(recovered);
        if (review) { setChecked({ task, review }); setReference(null); }
        else setError(reason instanceof Error ? reason.message : 'Связь потеряна, ответ не подтверждён');
      } catch {
        setError('Не удалось подтвердить сохранение. Повторите отправку с тем же ответом.');
      }
    } finally { setBusy(false); inFlight.current = false; }
  }

  async function openReference() {
    if (!session?.task || checked || busy || inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      const r = await api.variantTwoReference(session.id, session.task.instanceId);
      setReference(r);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Справка не открылась'); }
    finally { setBusy(false); inFlight.current = false; }
  }

  function advance() {
    if (!checked) return;
    setChecked(null); setNumeric(''); setChoiceIndex(null); setPlacements({}); setReference(null); setError('');
  }

  const done = session?.status === 'completed' && !checked;
  return <main className="workroom-screen level-one-shell variant-two-shell">
    <WorkroomBackdrop room={isPlot ? 'synoptic' : 'telegraph'} />
    <header className="level-one-topbar">
      <div><span className="shift-kicker">{GAME_MARK} · отдельный учебный сценарий</span><strong>Первая миссия · вариант 2</strong></div>
      <button type="button" className="shift-exit" onClick={onExit}>На станцию</button>
    </header>
    <div className="level-one-desk">
      <p className="variant-two-warning">Учебный черновик · методическая и независимая проверка ещё не завершена. Награды квалификации за этот вариант не начисляются.</p>
      {error && <div role="alert" className="shift-error"><p>{error}</p></div>}
      {!lobby && !error && <section className="level-one-card"><h1>Загружаем задание…</h1></section>}
      {lobby && !session && <section className="level-one-card">
        <span className="level-one-eyebrow">Кодовый пост · альтернативная версия</span>
        <h1>{lobby.title}</h1>
        <p>Пройдите три этапа: расшифруйте группы КН-01, закодируйте исходные наблюдения и постройте пуансоны на станционном планшете.</p>
        <p className="variant-two-telegram">AAXX 14121 26063 · 62708 11046 21062 30013 40108 52004</p>
        <p className="level-one-small">Сводка и дополнительные станции синтетические и не являются реальными наблюдениями. Основа кода — КН-01 SYNOP; учебный принцип проверки данных — В. И. Воробьёв, 1991, гл. 1.</p>
        <div className="level-one-rules"><span>{lobby.total} заданий</span><span>Без таймера</span><span>С сохранением прохождения</span></div>
        <button type="button" className="shift-primary" disabled={busy} onClick={() => void start()}>{busy ? 'Открываем бланк…' : 'Начать вариант 2'}</button>
      </section>}
      {session && task && !done && <section className="level-one-card level-one-task variant-two-task">
        <div className="level-one-task-top">
          <span className="level-one-eyebrow">Задание {checked ? session.progress.answered : session.progress.current} из {session.progress.total}</span>
          <Stage index={checked ? session.progress.answered : session.progress.current} />
        </div>
        <h1>{task.question}</h1>
        {task.payload?.encoded && <div className="kn01-code">{task.payload.encoded}</div>}
        {task.payload?.group && <div className="kn01-group">Группа: <code>{task.payload.group}</code></div>}
        {kind === 'numeric' && <p className="level-one-small">Для кодирования введите все пять цифр без пробелов; для дешифровки — физическое значение в указанных единицах.</p>}
        <form onSubmit={submit} aria-label="Ответ на задание">
          {kind === 'numeric' && <div className="level-one-number">
            <label htmlFor="variant-two-value">{task.definitionId.startsWith('kn01_v2_encode_') ? 'Кодовая группа из пяти цифр' : 'Расшифрованное значение'}</label>
            <div><input id="variant-two-value" type="text" inputMode={task.definitionId.startsWith('kn01_v2_encode_') ? 'numeric' : 'decimal'}
              value={numeric} disabled={Boolean(checked || busy)} onChange={event => setNumeric(event.target.value)} />
              {task.response.unit && <span>{task.response.unit}</span>}</div>
          </div>}
          {kind === 'choice' && <div className="shift-options" role="radiogroup" aria-label="Варианты ответа">
            {(task.payload?.options ?? []).map(option => <button key={option.id} type="button" role="radio" aria-checked={choiceIndex === option.id}
              className={choiceIndex === option.id ? 'is-selected' : ''} disabled={Boolean(checked || busy)}
              onClick={() => setChoiceIndex(option.id)}>{option.label}</button>)}
          </div>}
          {kind === 'stationPlot' && task.payload?.observations && task.payload.slots && <StationPlotTask
            payload={task.payload as StationPlotPayload} placements={placements} onChange={setPlacements} disabled={Boolean(checked || busy)} />}
          {kind === 'stationBoard' && task.payload?.observations && task.payload.slots && task.payload.stations && <StationBoardTask
            payload={task.payload as StationBoardPayload} placements={placements} onChange={setPlacements} disabled={Boolean(checked || busy)} />}
          {!checked && <button className="shift-primary" type="submit" disabled={!canSend}>{busy ? 'Проверяем…' : 'Проверить и сохранить'}</button>}
        </form>
        {!checked && <div className="level-one-help">
          <button type="button" className="level-one-text-button" disabled={busy || Boolean(reference || session.reference)}
            onClick={() => void openReference()}>{reference || session.reference ? 'Объяснение открыто' : 'Открыть объяснение'}</button>
        </div>}
        {(reference || session.reference) && !checked && <aside className="shift-reference"><h2>Разбор из справочника</h2><p>{(reference || session.reference)?.explanation}</p></aside>}
        {checked && <section className={`shift-feedback ${checked.review.correct ? 'is-correct' : 'is-wrong'}`}>
          <h2>{checked.review.correct ? 'Верно' : 'Разбор ошибки'}</h2>
          <p>{checked.review.explanation}</p>
          {!checked.review.correct && kind === 'numeric' && <p>Правильное значение: {String(checked.review.correctAnswer).replace('.', ',')}</p>}
          {!checked.review.correct && isPlot && <p>Сопоставьте размещение каждого элемента с правилом. Эталон хранится на сервере и раскрывается после проверки.</p>}
          {checked.review.sources.map(src => <p className="level-one-small" key={src.sourceId + src.locator}>{src.title} · {src.locator}</p>)}
          <button type="button" className="shift-primary" onClick={advance}>{session.status === 'completed' ? 'Посмотреть итог' : 'Следующее задание'}</button>
        </section>}
      </section>}
      {done && session && <section className="level-one-card level-one-result">
        <span className="level-one-eyebrow">Черновое прохождение сохранено</span>
        <h1>Второй вариант миссии завершён</h1>
        <p>Вы выполнили дешифровку, кодирование и станционное нанесение.</p>
        <dl className="level-one-stats">
          <div><dt>Верно</dt><dd>{session.progress.correct} / {session.progress.total}</dd></div>
          <div><dt>Самостоятельно</dt><dd>{session.unassistedCorrect}</dd></div>
          <div><dt>Со справкой</dt><dd>{session.assistedTasks}</dd></div>
        </dl>
        <p className="level-one-small">Этот результат не влияет на квалификационный рейтинг и официальные награды.</p>
        <div className="level-one-actions"><button type="button" className="shift-primary" disabled={busy} onClick={() => void start()}>Пройти снова</button><button type="button" className="secondary-button" onClick={onExit}>На станцию</button></div>
      </section>}
    </div>
  </main>;
}
