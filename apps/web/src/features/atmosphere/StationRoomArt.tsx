import { useEffect, useState, type CSSProperties } from 'react';
import { useRoomLight } from './AtmosphereProvider';
import './station-room-art.css';

export interface StationRoomArtProps {
  /** Decorative weather chosen by the atmosphere settings; never an observation. */
  rain: boolean;
  reducedMotion: boolean;
  className?: string;
  presentation?: 'vignette' | 'scene';
  room?: 'reading' | 'telegraph' | 'synoptic';
}

const DROPS = [48, 52, 56, 61, 65, 69, 73, 77, 81, 85, 90, 95] as const;
const ROOMS = {
  reading: { root: '/assets/atmosphere/station-room-r01', label: 'Тихая читальня станции: книга, тёплый свет лампы', drops: DROPS },
  telegraph: { root: '/assets/atmosphere/workrooms-r01/telegraph', label: 'Телеграфная станции: телетайп, радиоприёмник и тёплая настольная лампа', drops: [18, 21, 24, 28, 31, 35, 39, 42, 46, 50, 54, 57] },
  synoptic: { root: '/assets/atmosphere/workrooms-r01/synoptic', label: 'Синоптическая комната: картографический стол, карты и зелёная лампа', drops: [5, 8, 11, 14, 17, 21, 25, 28, 32, 35, 39, 42] },
};

/** The same layered reading room supports a vignette and a full-screen scene. */
export function StationRoomArt({ rain, reducedMotion, className = '', presentation = 'vignette', room = 'reading' }: StationRoomArtProps) {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const [layers, setLayers] = useState(0);
  const art = ROOMS[room];
  const light = useRoomLight();

  useEffect(() => {
    const updateVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  return (
    <div
      className={`station-room-art${presentation === 'scene' ? ' station-room-art--scene' : ''} ${className}`.trim()}
      role="img"
      aria-label={`${art.label} и ${rain ? 'дождь за окном' : 'вид на залив'}.`}
      data-raining={rain ? 'true' : 'false'}
      data-paused={reducedMotion || hidden ? 'true' : 'false'}
      data-library-scene={presentation === 'scene' && room === 'reading' ? 'true' : undefined}
      data-room={room}
      data-layers-ready={layers === 3}
      data-light={light}
      style={{ '--room-glass-mask': `url('${art.root}/window-mask.png')` } as CSSProperties}
    >
      <div className="station-room-art__plane">
        <img className="station-room-art__window" onLoad={() => setLayers(n => n | 1)} src={`${art.root}/window-view.png`} alt="" width={512} height={288} draggable={false} />
        {rain && (
          <div className="station-room-art__rain" aria-hidden="true">
            {!reducedMotion && art.drops.map((left, index) => (
              <i
                key={left}
                className="station-room-art__drop"
                style={{
                  left: `${left}%`,
                  '--drop-delay': `${-(index * 0.23)}s`,
                  '--drop-duration': `${1.6 + (index % 4) * 0.19}s`,
                } as CSSProperties}
              />
            ))}
          </div>
        )}
        <img className="station-room-art__interior" onLoad={() => setLayers(n => n | 2)} src={`${art.root}/room-front.png`} alt="" width={512} height={288} draggable={false} />
        {room === 'telegraph' && presentation === 'scene' && <TelegraphDetails />}
      </div>
    </div>
  );
}

/** Decorative marks share the artist's 512×288 plane. No text or task data
 * appears on the distant tape or the receiver. Only the steam moves. */
function TelegraphDetails() {
  return <svg className="telegraph-details" viewBox="0 0 512 288" shapeRendering="crispEdges" aria-hidden="true">
    <g className="telegraph-shore" fill="#ffd085">
      <path d="M256 120h1v4h-1z M259 120h1v4h-1z M273 118h2v6h-2z M280 118h1v6h-1z M276 109h1v2h-1z" />
      <path d="M224 133h1v1h-1z M231 132h2v1h-2z M237 129h1v1h-1z M213 135h1v1h-1z" />
      <path opacity=".56" d="M214 138h2v1h-2z M211 140h2v1h-2z M223 136h1v1h-1z M228 136h3v1h-3z" />
    </g>
    <path fill="#e8f2ff" opacity=".55" d="M178 140h10v1h-10z M185 139h6v1h-6z M162 135h7v1h-7z M205 136h5v1h-5z" />
    <path fill="#ffde90" d="M140 176v-5h1v-2h1v-1h2v-1h6v1h2v1h1v2h1v5h-1v-1h-2v-1h-8v1h-2v1z" />
    <path fill="#734d39" d="M141 172h1v1h-1z M143 170h1v1h-1z M146 168h1v2h-1z M149 169h1v1h-1z M152 172h1v1h-1z M147 175v-2h1v-2h1v2h-1v2z" />
    <path fill="#ffaf42" d="M129 183h4v1h-4z M131 185h2v1h-2z" />
    <path fill="#fff2bf" d="M153 185h2v1h-2z M145 186h2v1h-2z M135 186h2v1h-2z M165 185h11v1h-11z M166 187h1v4h-1z" />
    <g fill="#815331" opacity=".68">
      <path d="M76 182l9-3h3l-10 4z M90 178l4-1h2l-5 2z M79 185l7-2h2l-8 3z M90 182l6-2h2l-7 3z" />
    </g>
    <g className="telegraph-steam" fill="#fff6db">
      <path d="M168 181v-3h1v-2h1v-2h-1v-1h-1v-2h1v-2h1v2h-1v1h1v1h1v3h-1v2h-1v3z" />
      <path d="M173 181v-2h1v-2h-1v-3h1v2h1v3h-1v2z" />
    </g>
  </svg>;
}
