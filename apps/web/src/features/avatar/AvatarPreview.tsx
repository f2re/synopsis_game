import { useEffect, useRef, useState } from 'react';
import {
  avatarPreviewBounds, avatarProfileKey, drawAvatarComposite, modularAvatarCompositor,
  type AvatarComposite, type AvatarDirection, type AvatarLease,
} from '@synopsis/world-engine/avatar';
import type { AvatarProfile } from '../../api';

export type { AvatarDirection } from '@synopsis/world-engine/avatar';

export interface AvatarPreviewProps {
  avatar: AvatarProfile;
  direction?: AvatarDirection;
  hairstyleThumbnail?: boolean;
  onRigLoaded?: (revision: string) => void;
}

/** Static fitting only. Gameplay must import SavedAvatarPortrait instead. */
export function AvatarPreview({ avatar, direction = 'down', hairstyleThumbnail = false, onRigLoaded }: AvatarPreviewProps) {
  const key = `${avatarProfileKey(avatar)}:${direction}`;
  const [loaded, setLoaded] = useState<{ key: string; value: AvatarComposite } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let lease: AvatarLease<AvatarComposite> | undefined;
    setFailure(null);
    void modularAvatarCompositor.acquireStatic(avatar, direction).then((acquired) => {
      if (!active) { acquired.release(); return; }
      lease = acquired;
      setLoaded({ key, value: acquired.value });
      onRigLoaded?.(acquired.value.manifest.revision);
    }).catch(() => {
      if (active) setFailure(key);
    });
    return () => { active = false; lease?.release(); };
  }, [key, onRigLoaded]);

  if ((!loaded || loaded.key !== key) && hairstyleThumbnail) return <span className="inventory-hairstyle-thumbnail" aria-hidden="true" />;
  if (!loaded || loaded.key !== key) return <div className="inventory-preview-placeholder" role="status">
    {failure === key ? 'Примерка недоступна. Выбранные вещи можно сохранить; портрет появится после ответа сервера.' : 'Открываем примерку…'}
  </div>;
  return <StaticAvatarCanvas composite={loaded.value} hairstyleThumbnail={hairstyleThumbnail} jacket={avatar.top === 'top.center-jacket' || avatar.top === 'top.field-jacket'} />;
}

/** Room light pass for the 96×144 standing pose. These small plane and fold
 * masks use the body's pivot, never the wider companion box. Source-atop
 * keeps every silhouette and never edits the shared atlas or saved portrait. */
function lightFitting(context: CanvasRenderingContext2D, composite: AvatarComposite, jacket: boolean) {
  if (composite.manifest.rigId !== 'player.modular.r01.v1' || composite.manifest.revision !== 'station-r02-20261116') return;
  const [x, y] = avatarPreviewBounds(composite).bodyAt;
  const side = composite.direction === 'right' || composite.direction === 'left';
  context.save();
  context.globalCompositeOperation = 'source-atop';
  context.translate(x + composite.body.frame.pivot[0], y);
  const facets = (color: string, areas: Array<[number, number, number, number]>) => {
    context.fillStyle = color;
    for (const [left, top, width, height] of areas) context.fillRect(left, top, width, height);
  };
  // Warm window side, blue reflected light down the opposite sleeve.
  facets('#ffba6357', [[-19,5,17,4],[-18,9,8,3],[-19,12,4,10],[-14,17,2,7]]);
  facets('#100c353d', [[4,16,14,5],[7,21,9,10],[-9,32,18,3]]);
  if (side) {
    facets('#1215337d', [[-8,52,2,15],[-10,67,4,10],[3,47,7,5],[5,52,6,15],[3,67,7,12],[0,91,12,2],[3,93,10,11],[2,104,8,4],[4,108,7,10],[1,118,10,6]]);
    facets('#fbbd7745', [[-15,42,11,3],[-14,45,4,8],[-16,54,4,18],[-11,92,3,12],[-10,106,3,8]]);
    facets('#8dc7ff40', [[-3,45,6,4],[-3,49,4,9],[-5,58,4,5],[-6,66,4,3],[-6,70,2,7]]);
  } else {
    facets('#11113278', [[-16,54,4,12],[-19,66,5,10],[10,58,4,16],[7,75,7,6],[14,47,4,13],[14,61,6,8],[16,69,7,9],[-13,81,26,3]]);
    facets('#ffc47059', [[-20,43,9,4],[-22,47,5,5],[-24,52,4,7],[-26,59,4,5],[-29,64,5,6],[-31,70,5,7]]);
    facets('#91c6ff4d', [[11,43,8,3],[16,46,5,5],[19,51,4,7],[21,58,5,6],[24,65,4,4],[26,69,5,7],[-9,46,5,4],[-12,50,7,3],[-10,59,5,6],[-11,65,3,5]]);
    facets('#11143395', [[-16,84,32,3],[-7,87,10,4],[-5,91,7,6],[-6,97,5,9],[-7,106,5,4],[-10,110,5,3],[-8,113,4,8],[11,88,5,8],[10,96,6,9],[7,105,9,3],[11,108,5,9],[8,117,9,5],[-16,121,34,4]]);
    facets('#fac87f42', [[-15,87,3,8],[-16,95,3,10],[-17,105,3,3],[-17,110,3,6],[-18,116,2,5]]);
    facets('#8db6f044', [[-12,93,4,6],[-13,99,4,6],[-13,109,5,1],[4,91,4,8],[6,99,4,4],[6,108,4,1],[4,112,4,5]]);
    if (jacket && composite.direction === 'down') {
      facets('#ffcc6f97', [[0,54,1,26],[-1,51,2,3],[-11,55,6,1],[6,55,5,1]]);
      facets('#130e3860', [[-11,56,7,2],[5,56,6,2],[-9,74,7,2],[4,73,5,2]]);
    }
  }
  context.restore();
}

function StaticAvatarCanvas({ composite, hairstyleThumbnail, jacket }: { composite: AvatarComposite; hairstyleThumbnail: boolean; jacket: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const bounds = avatarPreviewBounds(composite);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    if (hairstyleThumbnail) {
      const { width, height } = context.canvas;
      context.clearRect(0, 0, width, height);
      context.drawImage(composite.body.canvas, composite.body.frame.pivot[0] - width / 2, 0, width, height, 0, 0, width, height);
    } else {
      drawAvatarComposite(context, composite, 0);
      lightFitting(context, composite, jacket);
    }
  }, [composite, hairstyleThumbnail, jacket]);
  if (hairstyleThumbnail) return <canvas ref={ref} className="inventory-hairstyle-thumbnail" width={44} height={44} aria-hidden="true" />;
  const footX = bounds.bodyAt[0] + composite.body.frame.pivot[0];
  const footY = bounds.bodyAt[1] + composite.body.frame.pivot[1];
  return <canvas ref={ref} className="avatar-preview" width={bounds.width} height={bounds.height}
    role="img" aria-label="Неподвижная примерка одежды" data-avatar-renderer="editor-static"
    data-avatar-direction={composite.direction} data-avatar-frame="0" data-avatar-key={composite.key}
    style={{ width: bounds.width * 2, height: bounds.height * 2,
      transformOrigin: `${footX * 2}px ${footY * 2}px`,
      left: `calc(50% - ${footX * 2}px)`, top: `calc(var(--fitting-rug-y) - ${footY * 2}px)` }} />;
}
