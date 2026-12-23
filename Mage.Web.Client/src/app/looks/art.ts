import { useSettings } from '../stores/settings';

/**
 * Painted look art: transparent WebP pictures, one folder per kind under public/career-art, every picture of a kind
 * the same size. When the player turns painted art off in Settings, the drawn SVG and CSS versions show.
 */
export type ArtKind = 'achievement' | 'reward' | 'frame' | 'avatar' | 'portrait' | 'crest' | 'sleeve' | 'playmat' | 'companion' | 'sticker' | 'stamp' | 'plate-frame';

export function artUrl(kind: ArtKind, id: string): string {
  return `/career-art/${kind}/${id}.webp`;
}

/** Whether painted art shows (Settings, Display: Painted art; on unless the player turned it off). */
export function usePaintedArt(): boolean {
  return useSettings((state) => state.settings.paintedArt);
}
