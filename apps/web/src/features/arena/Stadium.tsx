import { memo } from 'react';

// Anchors in percent of the two authored 16:9 plates. Light effects are
// independent of the gameplay timeline and never cover an interactive hitbox.
const grandstand = [
  [4, 36], [11, 40], [15, 31], [21, 44], [92, 35], [88, 42], [82, 33], [95, 45],
];
const auditorium = [
  [9, 92], [16, 89], [24, 95], [30, 90], [40, 89], [48, 95],
  [54, 91], [67, 93], [72, 89], [81, 95], [88, 91], [94, 93],
];

export const Stadium = memo(function Stadium({ cup, finished }: { cup: boolean; finished: boolean }) {
  return <div className="arena-stadium" aria-hidden="true">
    {(cup ? auditorium : grandstand).map(([x, y], index) => <i className="arena-cheer" key={index}
      style={{ left: x + '%', top: y + '%', animationDelay: -index * .39 + 's' }} />)}
    {finished && <div className="arena-finale">
      {Array.from({ length: 28 }, (_, i) => <i key={i} style={{
        left: ((i * 37) % 96) + 2 + '%',
        animationDelay: (i * 17 % 29) / 25 + 's',
      }} />)}
    </div>}
  </div>;
});
