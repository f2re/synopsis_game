import { heroRevision } from '../../../../../assets/source/characters/hero-r16/paintHero.mjs';
import { useEffect } from 'react';
import type { AvatarDirection } from '@synopsis/world-engine/avatar';
import type { AvatarProfile } from '../../api';
import { LiveHero } from './LiveHero';

export type { AvatarDirection } from '@synopsis/world-engine/avatar';

export interface AvatarPreviewProps {
  avatar: AvatarProfile;
  direction?: AvatarDirection;
  still?: boolean;
  hairstyleThumbnail?: boolean;
  onRigLoaded?: (revision: string) => void;
}

export function AvatarPreview({ avatar, direction = 'down', hairstyleThumbnail, still, onRigLoaded }: AvatarPreviewProps) {
  // The server still versions the immutable identity snapshot separately.
  useEffect(() => onRigLoaded?.(heroRevision), [onRigLoaded]);
  return hairstyleThumbnail
    ? <LiveHero avatar={avatar} portrait className="inventory-hairstyle-thumbnail" />
    : <LiveHero avatar={avatar} direction={direction} className="avatar-preview" still={still} fitting />;
}
