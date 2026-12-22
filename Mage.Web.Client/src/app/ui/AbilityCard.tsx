import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { cardChanges } from '../../core/game/cardChanges';
import { storyRules } from '../../core/game/castHalf';
import { splitRules } from '../../core/game/glossary';
import { chosenModes } from '../../core/game/stackTargets';
import type { CardView, StackAbilityView } from '../../protocol/generated/views';
import { useT, type MessageKey } from '../i18n';
import { CardFace } from './CardFace';
import { RulesLine } from './RulesText';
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
  return [...rules, ...hints.map((hint) => hint.text)].filter(Boolean).slice(0, 4);
}

/** Smallest the text gets to fit the box, as a share of its usual size. */
const MIN_TEXT_SCALE = 0.5;

/** Shrinks the text in `box` (through its --fit property) until it fits, down to MIN_TEXT_SCALE. */
function useFitText(text: string) {
  const box = useRef<HTMLDivElement>(null);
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
  return box;
}

/**
 * An ability on the stack, drawn like its source on the battlefield: the source's art in a rim of its colour, with
 * the source's name, the kind of ability and its text written over it. A source with no printing (an emblem, a
 * dungeon) gets a plain background.
 */
export function AbilityCard({ ability, half, sleeve, style, className }: {
  ability: CardView;
  /** the half of its source the ability belongs to (a Room door's trigger): that half's art and name */
  half?: { side: 'left' | 'right'; name: string } | null;
  sleeve?: string;
  style?: CSSProperties;
  className?: string;
}) {
  const t = useT();
  const source = (ability as StackAbilityView).sourceCard;
  const name = half?.name ?? source?.displayName ?? source?.name ?? t('ui.ability');
  const modes = chosenModes(ability);
  const text = (
    <AbilityText name={name} kind={t(kindOf(ability))} lines={modes.length > 0 ? modes : abilityLines(ability)} card={source} />
  );
  if (source?.expansionSetCode) {
    return <CardFace card={source} compact nameless artFocus={half?.side} sleeve={sleeve} style={style} className={className} overlay={text} />;
  }
  return (
    <div className={[styles.sleeve, className ?? ''].join(' ')} style={{ ...(sleeve ? { '--sleeve': sleeve } : {}), ...style } as CSSProperties}>
      <div className={styles.plain}>{text}</div>
    </div>
  );
}

function AbilityText({ name, kind, lines, card }: { name: string; kind: string; lines: string[]; card?: CardView }) {
  const box = useFitText(lines.join('\n'));
  return (
    <div className={styles.face}>
      <div className={styles.band}>{name}</div>
      <div ref={box} className={styles.box}>
        <div className={styles.kind}>{kind}</div>
        {lines.map((line, index) => <p key={index}><RulesLine line={line} card={card} /></p>)}
      </div>
    </div>
  );
}

/**
 * A modal spell as cast, drawn like an ability: its art in a rim of its colour, its name, and only the modes chosen
 * (core/game/stackTargets chosenModes, which callers check first).
 */
export function ModesCard({ spell, sleeve, style, className }: {
  spell: CardView;
  sleeve?: string;
  style?: CSSProperties;
  className?: string;
}) {
  const t = useT();
  const text = <AbilityText name={spell.displayName ?? spell.name ?? ''} kind={t('ui.chosenModes')} lines={chosenModes(spell)} card={spell} />;
  return <CardFace card={spell} compact nameless sleeve={sleeve} style={style} className={className} overlay={text} />;
}

/**
 * An Adventure or Omen spell as cast (core/game/castHalf), drawn like an ability: its card's art, its own name, type
 * line and rules.
 */
export function StoryCard({ spell, sleeve, style, className }: {
  spell: CardView;
  sleeve?: string;
  style?: CSSProperties;
  className?: string;
}) {
  const { left, right } = cardChanges(spell, null).types;
  const types = [left, right].map((words) => words.map((word) => word.text).join(' ')).filter(Boolean).join(' — ');
  const text = <AbilityText name={spell.displayName ?? spell.name ?? ''} kind={types} lines={storyRules(splitRules(spell).rules)} card={spell} />;
  return <CardFace card={spell} compact nameless sleeve={sleeve} style={style} className={className} overlay={text} />;
}
