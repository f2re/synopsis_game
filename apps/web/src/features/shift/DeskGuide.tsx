import './DeskGuide.css';

type Cue = 'study' | 'explain' | 'consider' | 'correct' | 'review' | 'finish' | 'hurry';

/** Decorative only. The server response, never a draft answer, chooses feedback. */
export function DeskGuide({ cue, compact = false }: { cue: Cue; compact?: boolean }) {
  return <span className={compact ? 'desk-guide desk-guide--compact' : 'desk-guide desk-guide--scene'}
    aria-hidden="true" data-cue={cue}><i /></span>;
}
