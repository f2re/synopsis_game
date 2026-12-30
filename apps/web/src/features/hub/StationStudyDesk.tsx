import { useRef, useState } from 'react';
import library from '../../../../../content/library/synoptic_library.json';
import { PixelIcon } from '../ui/PixelIcon';
import './study-desk.css';

// These are reading queues. No grade, timer, account or reward is involved.
// The text and the deep link both come from the same published article.
const decks = {
  radar: { name: 'Облака и осадки', icon: 'radar', articles: ['cloud-cover', 'precipitation', 'present-weather'] },
  cartography: { name: 'Синоптическая карта', icon: 'cartography', articles: ['map-highlighting', 'isobars', 'fronts'] },
  lab: { name: 'Высотный анализ', icon: 'weather', articles: ['sounding', 'absolute-topography', 'relative-topography'] },
} as const;
export type ReadingDesk = keyof typeof decks;

interface Props {
  desk: ReadingDesk;
  onFronts: () => void;
  onArticle: (title: string, id: string) => void;
  onClose: () => void;
}

export function StationStudyDesk({ desk, onFronts, onArticle, onClose }: Props) {
  const deck = decks[desk];
  const [queue, setQueue] = useState<readonly string[]>(deck.articles);
  const [revealed, setRevealed] = useState(false);
  const [repeats, setRepeats] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const card = library.articles.find(article => article.id === queue[0]);
  const count = deck.articles.length - queue.length;

  function advance(repeat: boolean) {
    if (repeat) setRepeats(n => n + 1);
    setQueue(rest => repeat ? [...rest.slice(1), rest[0]] : rest.slice(1));
    setRevealed(false);
    heading.current?.focus();
  }

  return <section className="study-desk" data-desk={desk}>
    <div className="study-desk__scene">
      <PixelIcon name={deck.icon} size={64} alt="" />
      <strong>{deck.name}</strong>
      <span>Разобрано {count} из {deck.articles.length}</span>
      <div aria-hidden="true">{deck.articles.map((id, i) => <i key={id} data-complete={i < count} />)}</div>
      {desk === 'cartography' && <button className="hub-action hub-action--primary" type="button" onClick={onFronts}>Фронты на карте</button>}
    </div>
    <div className="study-desk__card">
      <h3 tabIndex={-1} ref={heading} aria-live="polite">{card?.title ?? (queue.length ? 'Материал недоступен' : 'Все карточки разобраны')}</h3>
      {card ? <>
        <div aria-live="polite">
          {revealed ? <><p>{card.summary}</p><p className="study-desk__tip">{card.tip}</p></>
            : <p>Вспомните, что означает этот термин. Сверьтесь с объяснением и отложите сложную карточку на повторение.</p>}
        </div>
        <div className="study-desk__actions">
          {revealed ? <>
            <button type="button" className="hub-action hub-action--primary" onClick={() => advance(false)}>Помню</button>
            <button type="button" className="hub-action" onClick={() => advance(true)}>Повторить</button>
          </> : <button type="button" className="hub-action hub-action--primary" onClick={() => { setRevealed(true); heading.current?.focus(); }}>Показать объяснение</button>}
          <button type="button" className="hub-action" onClick={() => onArticle(card.title, card.id)}>Читать в библиотеке</button>
        </div>
      </> : <>
        {!queue.length && <p>Карточек разобрано — {count}. Повторов — {repeats}.</p>}
        <div className="study-desk__actions">
          <button type="button" className="hub-action hub-action--primary" onClick={onClose}>На площадь</button>
          {!queue.length && <button type="button" className="hub-action" onClick={() => {
            setQueue(deck.articles); setRepeats(0); heading.current?.focus();
          }}>Пройти ещё раз</button>}
        </div>
      </>}
    </div>
  </section>;
}
