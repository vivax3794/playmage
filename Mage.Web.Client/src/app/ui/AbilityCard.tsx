import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { stripMarkup } from '../../core/game/prompt';
import { splitRules } from '../../core/game/glossary';
import { chosenModes } from '../../core/game/stackTargets';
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
  const t = useT();
  const source = (ability as StackAbilityView).sourceCard;
  if (source?.expansionSetCode) {
    const modes = chosenModes(ability);
    const text = <CardTextOverlay heading={t(kindOf(ability))} lines={modes.length > 0 ? modes : abilityLines(ability)} />;
    return <CardFace card={source} printed sleeve={sleeve} style={style} className={className} overlay={text} />;
  }
  return <PrintedAbility ability={ability} sleeve={sleeve} style={style} className={className} />;
}

/** A modal spell's chosen modes, to draw over its text box in place of every mode (CardFace's overlay); null for other spells. */
export function ChosenModesText({ spell }: { spell: CardView }) {
  const t = useT();
  const modes = chosenModes(spell);
  return modes.length > 0 ? <CardTextOverlay heading={t('ui.chosenModes')} lines={modes} /> : null;
}

/** Text over a printed card's text box, made smaller until it fits. */
function CardTextOverlay({ heading, lines }: { heading: string; lines: string[] }) {
  const box = useRef<HTMLDivElement>(null);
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
      <div className={styles.textKind}>{heading}</div>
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
