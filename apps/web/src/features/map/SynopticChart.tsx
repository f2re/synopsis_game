import { useEffect, useRef } from 'react';
import { paintTerrain } from './terrain';

type Point = [number, number];
type Curve = [Point, Point, Point, Point];

// An illustration in a fixed viewBox. Only a numbered feature is selectable.
// We never compare pointer coordinates against a sampled pixel or a bounding box.
const lines: Curve[][] = [
  [[[184,414],[287,259],[478,340],[629,195]]],
  [[[629,195],[738,118],[865,141],[1008,251]]],
  [[[477,134],[409,47],[603,-28],[651,98]],[[651,98],[664,132],[654,170],[629,195]]],
  [[[548,389],[690,283],[812,393],[992,312]]],
];
const blue = '#0059ed', red = '#fa263b', purple = '#8711ce';
function point([a,b,c,d]: Curve, t: number): Point {
  const u = 1-t;
  const at = (j: number) => u**3*a[j] + 3*u*u*t*b[j] + 3*u*t*t*c[j] + t**3*d[j];
  return [at(0), at(1)];
}

function trace(curves: Curve[], count: number, markerAt = .48) {
  const samples = curves.flatMap(curve => Array.from({ length: 100 }, (_, i) => point(curve, i/100)));
  samples.push(curves[curves.length-1][3]);
  const length = [0];
  for (let i=1; i<samples.length; i++) length.push(length[i-1] +
    Math.hypot(samples[i][0]-samples[i-1][0], samples[i][1]-samples[i-1][1]));
  const at = (t: number) => samples[length.findIndex(v => v >= t * length[length.length-1])];
  return {
    segments: Array.from({length: count}, (_, i) => {
      const [x,y] = at((i+.5)/count);
      const a = at((i+.39)/count), b = at((i+.61)/count);
      return { x, y, angle: Math.atan2(b[1]-a[1], b[0]-a[0])*180/Math.PI,
        points: Array.from({length: 11}, (_, j) => at((i+j/10)/count).map(Math.round).join(',')).join(' ') };
    }),
    marker: at(markerAt), points: samples.map(p => p.map(Math.round).join(',')).join(' '),
  };
}
const mapLines = lines.map((curves,i) => trace(curves, [9,8,7,8][i], i === 2 ? .67 : .48));
const keyLine = trace([[[7,38],[52,12],[98,10],[147,22]]],4);

function Glyphs({ line, kind }: { line: typeof mapLines[number]; kind: number }) {
  return <>{line.segments.map(({ points, x, y, angle }, j) => {
    const triangle = kind === 0 || (kind >= 2 && j % 2 === 0);
    const color = kind === 2 ? purple : triangle ? blue : red;
    // The successive cold and warm symbols of a stationary front face opposite sides.
    const side = kind === 0 || (kind === 3 && triangle) ? -1 : 1;
    return <g key={j} fill={color}>
      <polyline points={points} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path transform={`translate(${Math.round(x)} ${Math.round(y)}) rotate(${angle}) scale(1 ${side})`}
        d={triangle ? 'M-14 0 L0 -20 L14 0Z' : 'M-14 0a14 14 0 0 1 28 0Z'} />
    </g>;
  })}</>;
}

export function FrontKey({ kind }: { kind: number }) {
  return <svg viewBox="0 0 154 60" aria-hidden="true"><Glyphs line={keyLine} kind={kind} /></svg>;
}

interface Props {
  compact?: boolean;
  order?: number[];
  active?: number;
  selected?: number;
  correct?: number;
  onPick?: (index: number) => void;
  onAmbiguous?: () => void;
}

export function SynopticChart({ compact, order, active, selected, correct, onPick, onAmbiguous }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) paintTerrain(canvas.current);
  }, []);
  return <div style={{width:'100%', aspectRatio:'1000/410', position:'relative', background:'#205681'}} aria-hidden={!order}>
    <canvas ref={canvas} width={1000} height={410} style={{width:'100%', height:'100%', display:'block', imageRendering:'pixelated'}} />
    <svg aria-hidden="true" viewBox="0 0 1000 410" style={{width:'100%',height:'100%',position:'absolute',inset:0}}>
      <g fill="none" stroke="#caf4ff" opacity=".27" strokeDasharray="4 5">
        {Array.from({length:12},(_,i) => <path key={i} d={`M${i*98-42} 410l${60-i*10} -410`}/>)}
        {[15,115,215,315].map(y => <path key={y} d={`M0 ${y} q500 62 1000 0`} />)}
      </g>
      <g fill="none" stroke="#fff" strokeWidth="1.8" opacity=".86">
        {[50,73,99,127,152,174,199].map(r => <ellipse key={r} cx="533" cy="120" rx={r*1.27} ry={r*.87} transform="rotate(9 533 120)" />)}
        {[54,86,119,155].map(r => <ellipse key={r} cx="112" cy="209" rx={r*.89} ry={r} transform="rotate(25 112 209)" />)}
        <path d="M793 -5Q782 164 902 427 M848 -10Q776 167 968 430 M912 -20 Q850 120 1030 374 M966 -5 Q927 90 1050 234" />
      </g>
      {!compact && <g textAnchor="middle" fontFamily="system-ui,sans-serif" fontWeight="900" stroke="#edefff" strokeWidth="5" paintOrder="stroke">
        <text x="533" y="121" fill="#c21739" fontSize="44">Н</text><text x="533" y="148" fill="#0b234c" fontSize="22">990</text>
        <text x="112" y="210" fill="#0b4fc8" fontSize="44">В</text><text x="112" y="237" fill="#0b234c" fontSize="22">1030</text>
      </g>}
      {(order ?? [0,1,2,3]).map((kind, i) => {
        const line = mapLines[kind];
        const halo = correct === i ? '#57ffbf' : selected === i ? '#ff957f' : active === i ? '#ffe482' : '#ffffff';
        return <g key={kind} className={onPick ? 'synoptic-pick' : undefined} onClick={onPick && (() => onPick(i))} style={{cursor:onPick?'pointer':'inherit'}}>
          <polyline points={line.points} fill="none" stroke={halo} strokeWidth={halo === '#ffffff' ? 9 : 22} strokeLinejoin="round" opacity=".78" />
          <Glyphs line={line} kind={kind} />
          {onPick && <polyline points={line.points} strokeWidth="44" fill="none" stroke="transparent" />}
        </g>;
      })}
      {/* Shared junction and overlapping hit strokes are deliberately ungraded. */}
      {onPick && <circle cx="629" cy="195" r="54" fill="transparent" onClick={onAmbiguous} />}
    </svg>
    {order?.map((kind,i) => {
      const unnamed = active !== undefined && correct === undefined;
      if (unnamed && i !== active) return null;
      const [x,y] = mapLines[kind].marker;
      return <button type="button" key={i} className="front-pin" aria-label={unnamed ? 'Выделенный фронт' : `Линия ${i+1}`}
        data-state={i===correct?'right':i===selected?'wrong':i===active?'target':'neutral'}
        style={{ left:x/10+'%',top:`clamp(24px, ${y/4.1}%, 100% - 24px)` }} disabled={!onPick} onClick={() => onPick?.(i)}>{unnamed ? '?' : i+1}</button>;
    })}
  </div>;
}
