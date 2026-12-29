import { useMemo } from 'react';

export interface DigitSegment {
  digits: string;
  symbol: string;
  title: string;
  decodedValue: string;
  colorRole: 'cyan' | 'amber' | 'green' | 'purple' | 'blue';
}

interface DigitAnatomyProps {
  codeGroup: string;
  groupType?: string;
  resolvedValue?: number;
}

export function parseGroupAnatomy(group: string, groupType: string = '', resolvedValue?: number): DigitSegment[] {
  const g = group.trim();

  // Nddff
  if (g.length === 5 && (groupType.includes('Nddff') || (!g.startsWith('1') && !g.startsWith('2') && !g.startsWith('3') && !g.startsWith('4') && !g.startsWith('5')))) {
    return [
      { digits: g[0], symbol: 'N', title: 'Общая облачность', decodedValue: `${g[0]} баллов`, colorRole: 'cyan' },
      { digits: g.slice(1, 3), symbol: 'dd', title: 'Направление ветра', decodedValue: `${Number(g.slice(1, 3)) * 10}°`, colorRole: 'amber' },
      { digits: g.slice(3, 5), symbol: 'ff', title: 'Скорость ветра', decodedValue: `${Number(g.slice(3, 5))} м/с`, colorRole: 'green' },
    ];
  }

  // 1snTTT
  if (g.startsWith('1') && g.length === 5) {
    const sign = g[1] === '1' ? '-' : '+';
    const val = (Number(g.slice(2, 5)) / 10).toFixed(1);
    return [
      { digits: '1', symbol: '1', title: 'Индикатор температуры', decodedValue: 'Температура воздуха', colorRole: 'blue' },
      { digits: g[1], symbol: 'sn', title: 'Знак температуры', decodedValue: g[1] === '0' ? 'Плюс (sn=0)' : 'Минус (sn=1)', colorRole: 'amber' },
      { digits: g.slice(2, 5), symbol: 'TTT', title: 'Величина температуры', decodedValue: `${sign}${val} °C`, colorRole: 'cyan' },
    ];
  }

  // 2snTdTdTd
  if (g.startsWith('2') && g.length === 5) {
    const sign = g[1] === '1' ? '-' : '+';
    const val = (Number(g.slice(2, 5)) / 10).toFixed(1);
    return [
      { digits: '2', symbol: '2', title: 'Индикатор точки росы', decodedValue: 'Точка росы', colorRole: 'blue' },
      { digits: g[1], symbol: 'sn', title: 'Знак точки росы', decodedValue: g[1] === '0' ? 'Плюс (sn=0)' : 'Минус (sn=1)', colorRole: 'amber' },
      { digits: g.slice(2, 5), symbol: 'TdTdTd', title: 'Величина точки росы', decodedValue: `${sign}${val} °C`, colorRole: 'cyan' },
    ];
  }

  // 3PoPoPoPo
  if (g.startsWith('3') && g.length === 5) {
    // Station pressure must use the task's server-resolved value, including
    // its station context, rather than displaying the shortened code as hPa.
    const decodedValue = typeof resolvedValue === 'number' && Number.isFinite(resolvedValue)
      ? `${resolvedValue.toFixed(1)} гПа`
      : 'Расшифровка недоступна';
    return [
      { digits: '3', symbol: '3', title: 'Индикатор давления на станции', decodedValue: 'Давление на станции', colorRole: 'blue' },
      { digits: g.slice(1, 5), symbol: 'PoPoPoPo', title: 'Давление на станции', decodedValue, colorRole: 'purple' },
    ];
  }

  // 4PPPP
  if (g.startsWith('4') && g.length === 5) {
    const raw = Number(g.slice(1, 5)) / 10;
    const full = raw < 500 ? (1000 + raw).toFixed(1) : raw.toFixed(1);
    return [
      { digits: '4', symbol: '4', title: 'Индикатор уровня моря', decodedValue: 'Приведённое давление', colorRole: 'blue' },
      { digits: g.slice(1, 5), symbol: 'PPPP', title: 'Давление уровня моря', decodedValue: `${full} гПа`, colorRole: 'green' },
    ];
  }

  // 5appp
  if (g.startsWith('5') && g.length === 5) {
    const val = (Number(g.slice(2, 5)) / 10).toFixed(1);
    return [
      { digits: '5', symbol: '5', title: 'Индикатор тенденции', decodedValue: 'Барическая тенденция', colorRole: 'blue' },
      { digits: g[1], symbol: 'a', title: 'Характеристика барографа', decodedValue: `Код ${g[1]}`, colorRole: 'amber' },
      { digits: g.slice(2, 5), symbol: 'ppp', title: 'Величина изменения за 3ч', decodedValue: `${val} гПа`, colorRole: 'cyan' },
    ];
  }

  // Default fallback
  return [
    { digits: g, symbol: groupType || 'КН-01', title: 'Кодовая группа', decodedValue: g, colorRole: 'cyan' }
  ];
}

export function DigitAnatomy({ codeGroup, groupType, resolvedValue }: DigitAnatomyProps) {
  const segments = useMemo(() => parseGroupAnatomy(codeGroup, groupType, resolvedValue), [codeGroup, groupType, resolvedValue]);

  return (
    <dl className="digit-anatomy" aria-label="Разбор кодовой группы">
      {segments.map(segment => (
        <div key={segment.symbol} data-tone={segment.colorRole}>
          <dt><b>{segment.digits}</b><span>{segment.title} ({segment.symbol})</span></dt>
          <dd>{segment.decodedValue.replace(/(\d)\.(?=\d)/g, '$1,')}</dd>
        </div>
      ))}
    </dl>
  );
}
