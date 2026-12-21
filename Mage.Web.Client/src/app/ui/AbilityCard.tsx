import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { stripMarkup } from '../../core/game/prompt';
import { splitRules } from '../../core/game/glossary';
import type { CardView, StackAbilityView } from '../../protocol/generated/views';
import { useT, type MessageKey } from '../i18n';
import { CardFace } from './CardFace';
import { PromptText } from './PromptText';
import styles from './AbilityCard.module.css';

function kindOf(card: CardView): MessageKey {
  const type = card.abilityType ?? '';
  if (type.startsWith('TRIGGERED')) return 'ui.ability.triggered';
  if (type.startsWith('ACTIVATED')) return 'ui.ability.activated';
  return 'ui.ability';
}

/** The ability's rules, then the server's live hints, which follow the rules with an icon name in front (#173). */
function abilityLines(ability: CardView): string[] {
  const { rules, hints } = splitRules(ability);
  return [...rules.map(stripMarkup), ...hints.map((hint) => hint.text)].filter(Boolean).slice(0, 4);
}

/** Smallest the text gets to fit the box, as a share of its usual size. */
const MIN_TEXT_SCALE = 0.5;

/**
 * An ability on the stack, printed as its source's card with the ability's text in place of the card's own: the
 * source's name, art, type line and frame, as the source looks on the battlefield. A source with no printing to show
 * (an emblem, a dungeon) is printed as a plain card with its name.
 */
export function AbilityCard({ ability, sleeve, style, className }: {
  ability: CardView;
  sleeve?: string;
  style?: CSSProperties;
  className?: string;
}) {
  const source = (ability as StackAbilityView).sourceCard;
  if (source?.expansionSetCode) {
    return <CardFace card={source} printed sleeve={sleeve} style={style} className={className} overlay={<AbilityText ability={ability} />} />;
  }
  return <PrintedAbility ability={ability} sleeve={sleeve} style={style} className={className} />;
}

/** The ability's kind and text over the source's text box, made smaller until it fits. */
function AbilityText({ ability }: { ability: CardView }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const lines = abilityLines(ability);
  const text = lines.join('\n');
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
  return (
    <div ref={box} className={styles.textBox}>
      <div className={styles.textKind}>{t(kindOf(ability))}</div>
      {lines.map((line, index) => <p key={index}><PromptText text={line} /></p>)}
    </div>
  );
}

function PrintedAbility({ ability, sleeve, style, className }: {
  ability: CardView;
  sleeve?: string;
  style?: CSSProperties;
  className?: string;
}) {
  const t = useT();
  const source = (ability as StackAbilityView).sourceCard;
  const name = source?.displayName ?? source?.name ?? t('ui.ability');
  return (
    <div className={[styles.sleeve, className ?? ''].join(' ')} style={{ ...(sleeve ? { '--sleeve': sleeve } : {}), ...style } as CSSProperties}>
      <div className={styles.card}>
        <div className={styles.title}>{name}</div>
        <div className={styles.art} />
        <div className={styles.kind}>{t(kindOf(ability))}</div>
        <div className={styles.text}>
          {abilityLines(ability).map((line, index) => <p key={index}><PromptText text={line} /></p>)}
        </div>
      </div>
    </div>
  );
}
