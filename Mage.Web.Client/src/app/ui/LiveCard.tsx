import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { cardChanges, type ChangedLine } from '../../core/game/cardChanges';
import { printsPowerToughness } from '../../core/game/cards';
import { useCardImage } from '../../core/images/useCardImage';
import type { CardView } from '../../protocol/generated/views';
import { frameOf } from './cardFrame';
import { ManaCost } from './ManaCost';
import { PromptText } from './PromptText';
import styles from './LiveCard.module.css';

/** Smallest the rules text gets to fit the box, as a share of its usual size. */
const MIN_TEXT_SCALE = 0.55;

function Words({ words }: { words: ChangedLine[] }) {
  return words.map((word, index) => (
    <span key={`${word.text}-${index}`} className={styles[word.change]}>{index > 0 ? ' ' : ''}{word.text}</span>
  ));
}

/**
 * A card drawn from what it is now rather than its printing: its name, cost, types, rules and power as the game has
 * them, over its art. Compared with `base`, its printing, what effects gave it is blue and what they took is struck
 * through; its power and toughness are coloured up or down.
 */
export function LiveCard({ card, base, style, className }: {
  card: CardView;
  base: CardView | null;
  style?: CSSProperties;
  className?: string;
}) {
  const art = useCardImage(card.expansionSetCode || card.isToken ? card : null, 'front', 'art_crop');
  const changes = cardChanges(card, base);
  const box = useRef<HTMLDivElement>(null);
  const text = changes.lines.map((line) => `${line.change}${line.text}`).join('\n');
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    let scale = 1;
    element.style.setProperty('--fit', '1');
    while (element.scrollHeight > element.clientHeight && scale > MIN_TEXT_SCALE) {
      scale -= 0.05;
      element.style.setProperty('--fit', String(scale));
    }
  }, [text]);
  const name = card.displayName ?? card.name ?? '';
  const { left, right } = changes.types;
  return (
    <div className={[styles.card, className ?? ''].join(' ')} style={{ '--frame': frameOf(card), ...style } as CSSProperties} role="img" aria-label={name}>
      <div className={styles.border}>
      <div className={styles.inner}>
        <div className={styles.title}>
          <span className={styles.name}>{name}</span>
          <ManaCost cost={card.manaCostLeftStr} size="sm" />
        </div>
        <div className={styles.art} style={typeof art === 'string' ? { backgroundImage: `url("${art}")` } : undefined} />
        <div className={styles.typeLine}>
          <Words words={left} />
          {right.length > 0 && <> — <Words words={right} /></>}
        </div>
        <div ref={box} className={styles.text}>
          {changes.lines.map((line, index) => (
            <p key={index} className={styles[line.change]}><PromptText text={line.text} /></p>
          ))}
        </div>
        {printsPowerToughness(card) && (
          <div className={styles.pt}>
            <span className={changes.power ? styles[changes.power] : undefined}>{card.power}</span>/
            <span className={changes.toughness ? styles[changes.toughness] : undefined}>{card.toughness}</span>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
