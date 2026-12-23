import { Globe } from 'lucide-react';
import { flagCode, flagText, flagLabel, sigilOf } from '../../core/social/identity';
import { PlateFrame } from '../looks/PlateFrame';
import { SigilIcon } from '../ui/SigilIcon';
import styles from './Avatar.module.css';

/** A player's disc: their sigil, or their initial, with a plate frame drawn round it when given one. */
export function Avatar({ name, avatarId, size = 'md', frame }: { name: string; avatarId?: number | null; size?: 'sm' | 'md' | 'lg'; frame?: string | null }) {
  const sigil = sigilOf(avatarId);
  const disc = (
    <span className={[styles.avatar, styles[size], sigil ? styles.sigil : ''].join(' ')} aria-hidden="true">
      {sigil ? <SigilIcon sigil={sigil} size="1em" /> : (name.slice(0, 1).toUpperCase() || '?')}
    </span>
  );
  return <PlateFrame frame={frame}>{disc}</PlateFrame>;
}

/** A player's flag, from the server's flag file name; nothing for the default globe unless asked. */
export function Flag({ flagName, always = false }: { flagName?: string | null; always?: boolean }) {
  const code = flagCode(flagName);
  if (code === 'world' && !always) return null;
  return <span className={styles.flag} role="img" aria-label={flagLabel(code)} title={flagLabel(code)}>{flagText(code) || <Globe size="1em" aria-hidden="true" />}</span>;
}
