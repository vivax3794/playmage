import type { CSSProperties } from 'react';
import type { CastHalf } from '../../core/game/castHalf';
import type { CardView } from '../../protocol/generated/views';
import { CardFace } from './CardFace';
import styles from './ScanHalf.module.css';

const CARD_RATIO = 63 / 88;
/** a half cut to fill the card's shape loses at most this share of its height; past it, it keeps bands at its sides */
const MAX_CROP = 0.06;

/**
 * One half of a printed card, cut from its scan and turned to read, in a card's shape: a split card's or Room's half
 * as cast, or an aftermath card's second half. A half narrower than a card shows a band of black at its sides.
 */
export function ScanHalf({ spell, half, sleeve, style, className }: {
  spell: CardView;
  half: Extract<CastHalf, { kind: 'scan' }>;
  sleeve?: string;
  style?: CSSProperties;
  className?: string;
}) {
  // sizes in units of the face's height: the scan's width (its height once turned), then the turned scan's width
  const share = half.to - half.from;
  const cover = (CARD_RATIO * CARD_RATIO) / share;
  const scanWidth = cover <= 1 + MAX_CROP ? cover : 1;
  const turnedWidth = scanWidth / CARD_RATIO;
  return (
    <div className={[styles.half, className ?? ''].join(' ')} style={style} data-half-turn={half.turn}>
      {/* the half alone, centred: the rest of the scan stays hidden */}
      <div className={styles.window} style={{ width: `${share * turnedWidth * 100}cqh` }}>
        <div
          className={styles.scan}
          style={{ width: `${scanWidth * 100}cqh`, left: `${turnedWidth * (0.5 - half.from) * 100}cqh`, transform: `translate(-50%, -50%) rotate(${half.turn}deg)` }}
        >
          <CardFace card={spell} sleeve={sleeve} size="normal" />
        </div>
      </div>
    </div>
  );
}
