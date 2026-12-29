import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { PracticeReviewEntry, ShiftProgress, ShiftReward } from '../../api';
import { SavedShiftReport, ShiftReport, AnswerNotes, type ReportActions } from './ShiftReport';
import { PixelIcon } from '../ui';
import { PixelScrollArea } from '../ui/PixelScrollArea';
import {
  ShiftWorkspace,
  type ShiftAnswerEvent,
  type ShiftExitReason,
} from './ShiftWorkspace';
import {
  getSynopticRhythm,
  MENTOR_TOPICS,
} from './shiftLore';
import './SeamlessShiftFlow.css';
import './LivingShiftFeedback.css';

interface ShiftFlowProps extends ReportActions {
  resultId: string | null;
  onRecord: (id: string) => void;
}

export function SeamlessShiftFlow({ resultId, onRecord, ...actions }: ShiftFlowProps) {
  const [liveId, setLiveId] = useState<string | null>(null);
  const [mentorOpen, setMentorOpen] = useState(false);
  const [mentorTopicId, setMentorTopicId] = useState<string>(MENTOR_TOPICS[0].id);
  const [journal, setJournal] = useState<PracticeReviewEntry[]>([]);
  const [debriefReason, setDebriefReason] = useState<Exclude<ShiftExitReason, 'startup-error'> | null>(null);
  const [serverProgress, setServerProgress] = useState<ShiftProgress | null>(null);
  const [assistedTasks, setAssistedTasks] = useState(0);
  const [reward, setReward] = useState<ShiftReward | null>(null);
  const mentorTrigger = useRef<HTMLButtonElement>(null);
  const mentorClose = useRef<HTMLButtonElement>(null);
  const mentorViewport = useRef<HTMLDivElement>(null);
  const rhythm = useMemo(() => getSynopticRhythm(), []);
  const journalActive = mentorTopicId === 'journal';
  const mentorTopic = MENTOR_TOPICS.find((topic) => topic.id === mentorTopicId) ?? MENTOR_TOPICS[0];
  const mistakes = journal.filter((entry) => !entry.firstAttemptCorrect);
  useEffect(() => {
    if (!mentorOpen) return;
    // Focusing the close button alone can leave all topics below the fold.
    const close = mentorClose.current;
    close?.focus({ preventScroll: true });
    close?.closest('.shift-mentor-panel')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [mentorOpen]);
  useEffect(() => { mentorViewport.current?.scrollTo({ top: 0, behavior: 'instant' }); }, [mentorTopicId]);

  function closeMentor() { setMentorOpen(false); mentorTrigger.current?.focus(); }
  function handleMentorTabs(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const ids = [...MENTOR_TOPICS.map(topic => topic.id), 'journal'];
    const index = ids.indexOf(mentorTopicId);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
    event.preventDefault(); setMentorTopicId(ids[next]);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  function handleShiftExit(reason: ShiftExitReason) {
    if (reason === 'startup-error') {
      actions.onExit();
      return;
    }
    setMentorOpen(false);
    setDebriefReason(reason);
  }

  function handleAnswerEvaluated(event: ShiftAnswerEvent) {
    if (event.reward) setReward(event.reward);
    setJournal((current) => {
      const withoutDuplicate = current.filter((item) => item.instanceId !== event.instanceId);
      return [...withoutDuplicate, event];
    });

    if (!event.correct) setMentorTopicId('journal');
    // Preserve the last feedback on screen, but make reload and browser
    // history safe as soon as the last answer is committed.
    if (event.answered === event.total && liveId) onRecord(liveId);
  }

  if (resultId !== null && resultId !== liveId) {
    return <SavedShiftReport key={resultId} id={resultId} {...actions} />;
  }

  const mentor = <>
      <button
        ref={mentorTrigger}
        type="button"
        className="shift-mentor-trigger"
        aria-expanded={mentorOpen}
        aria-label="Спросить Ольхина"
        aria-controls={mentorOpen ? 'shift-mentor-panel' : undefined}
        onClick={() => {
          if (mentorOpen) closeMentor();
          else setMentorOpen(true);
        }}
      >
        <PixelIcon name="guide" size="sm" />
        <span>Спросить Ольхина</span>
        {mistakes.length > 0 && <b className="shift-mentor-count" aria-label={`Ошибок первой попытки в разборе: ${mistakes.length}`}>{mistakes.length}</b>}
      </button>

      {mentorOpen && !debriefReason && (
        <aside id="shift-mentor-panel" className="shift-mentor-panel" aria-label="Клеёнчатая тетрадь Иннокентия Борисовича" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMentor(); } }}>
          <header>
            <div>
              <span>Клеёнчатая тетрадь</span>
              <strong>Иннокентий Борисович Ольхин</strong>
            </div>
            <button ref={mentorClose} type="button" onClick={closeMentor} aria-label="Закрыть тетрадь">×</button>
          </header>
          <PixelScrollArea label="Тетрадь наставника" className="shift-mentor-scroll" viewportRef={mentorViewport}>
          <p className="shift-mentor-greeting">Откройте нужную тему или просмотрите уже проверенные задания.</p>
          <div className="shift-mentor-tabs" role="tablist" aria-label="Закладки тетради" onKeyDown={handleMentorTabs}>
            {MENTOR_TOPICS.map((topic) => (
              <button
                key={topic.id}
                type="button"
                role="tab"
                id={`mentor-tab-${topic.id}`}
                aria-controls="mentor-topic-panel"
                tabIndex={mentorTopicId === topic.id ? 0 : -1}
                aria-selected={!journalActive && topic.id === mentorTopic.id}
                className={!journalActive && topic.id === mentorTopic.id ? 'is-active' : ''}
                onClick={() => setMentorTopicId(topic.id)}
              >
                {topic.label}
              </button>
            ))}
            <button
              type="button"
              role="tab"
              id="mentor-tab-journal"
              aria-controls="mentor-topic-panel"
              tabIndex={journalActive ? 0 : -1}
              aria-selected={journalActive}
              className={journalActive ? 'is-active' : ''}
              onClick={() => setMentorTopicId('journal')}
            >
              Разбор смены{mistakes.length > 0 ? ` · ${mistakes.length}` : ''}
            </button>
          </div>

          {journalActive ? (
            <section id="mentor-topic-panel" role="tabpanel" aria-labelledby="mentor-tab-journal" className="shift-mentor-page shift-journal-page">
              <h2>Разбор текущей смены</h2>
              {journal.length === 0 ? <p>Здесь появятся вопросы и объяснения после проверки.</p>
                : <AnswerNotes entries={[...journal].reverse()} />}
            </section>
          ) : (
            <section id="mentor-topic-panel" role="tabpanel" aria-labelledby={`mentor-tab-${mentorTopic.id}`} className="shift-mentor-page">
              <h2>{mentorTopic.title}</h2>
              <p>{mentorTopic.body}</p>
              <div><strong>Правило:</strong> {mentorTopic.rule}</div>
            </section>
          )}

          <footer>
            <span>Срок {rhythm.previousTermUtc}</span>
            <span>Подсказка объясняет принцип и не раскрывает ответ до проверки.</span>
          </footer>
          </PixelScrollArea>
        </aside>
      )}

  </>;

  return (
    <div className="seamless-shift-host">
      <ShiftWorkspace mentorButton={mentor} onExit={handleShiftExit} onAnswerEvaluated={handleAnswerEvaluated}
        onJournalLoaded={(entries, id) => { setJournal(entries); setLiveId(id); }}
        onProgressChanged={(progress, assisted) => { setServerProgress(progress); setAssistedTasks(assisted); }} />
      {debriefReason && serverProgress && <ShiftReport {...actions} progress={serverProgress}
        assisted={assistedTasks} entries={journal} reward={reward} onContinue={() => setDebriefReason(null)} />}
    </div>
  );
}
