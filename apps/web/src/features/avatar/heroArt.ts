import { deskSheet, type Sheets } from '../../../../../assets/source/characters/hero-r16/paintHero.mjs';
import type { AvatarProfile } from '../../api';

const urls = import.meta.glob<string>('../../../../../assets/source/characters/hero-r16/*.{png,webp}', {
  query: '?url', import: 'default', eager: true,
});
const assets = new Map(Object.entries(urls).map(([path,url]) => [path.split('/').pop()!.split('.')[0],url]));
type Page = Sheets[string];
const cache = new Map<string, Promise<Page>>();

function page(name: string): Promise<Page> {
  const pending = cache.get(name);
  if (pending) return pending;
  const loading = (async () => {
    const img = new Image();
    img.src = assets.get(name)!;
    await img.decode();
    const sheet = document.createElement('canvas');
    sheet.width = img.naturalWidth;
    sheet.height = img.naturalHeight;
    const ctx = sheet.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return { width: sheet.width, pixels: ctx.getImageData(0, 0, sheet.width, sheet.height).data };
  })();
  cache.set(name, loading);
  loading.catch(() => cache.delete(name));
  return loading;
}

export async function loadHero(avatar: AvatarProfile, direction: string, seated: boolean, pose = 'idle', animated = false): Promise<Sheets> {
  const head = direction === 'down' ? 'heads' : direction === 'up' ? 'rear' : 'sides';
  const expression = pose === 'win' ? 'joy' : pose === 'ready' || pose === 'submit' ? 'heads' : 'focus';
  const names = seated ? [deskSheet(avatar), 'kit', expression] : [head, 'kit', 'outfits'];
  if (!seated) {
    if (head === 'sides' && pose === 'walk' && !animated) names.push('walk');
    if (head === 'heads' && animated && avatar.heldItem === 'held.none') names.push('gesture');
    if (head === 'heads' && (pose === 'win' || pose === 'ready')) names.push('joy');
  }
  if ((seated && expression === 'focus') || (!seated && head !== 'rear' && animated)) names.push('lids');
  if (animated && seated) names.push('heads', 'focus', 'joy', 'lids');
  if (animated && head === 'heads' && !seated) names.push('joy');
  const unique = [...new Set(names)];
  const pages = await Promise.all(unique.map(page));
  return Object.fromEntries(unique.map((name,i) => [seated && i === 0 ? 'desk' : name, pages[i]]));
}
