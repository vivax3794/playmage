import { Fragment, useMemo } from 'react';
import { formatRule, type RulesPart } from '../../core/game/rulesText';
import type { CardView } from '../../protocol/generated/views';
import { TermText } from './TermText';
import styles from './RulesText.module.css';

function Parts({ parts, card }: { parts: RulesPart[]; card?: Pick<CardView, 'name' | 'displayName'> }) {
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          {part.reminder ? <i className={styles.reminder}>{part.text.trim()}</i> : <TermText text={part.text} card={card} />}
        </Fragment>
      ))}
    </>
  );
}

/**
 * One rules line as the server sends it, drawn the way a card prints it: chapter numbers and loyalty costs set apart,
 * ability words and reminder text in italics, listed modes as bullets, keywords explained on hover.
 */
export function RulesLine({ line, card }: { line: string; card?: Pick<CardView, 'name' | 'displayName'> }) {
  const rule = useMemo(() => formatRule(line), [line]);
  return (
    <span className={styles.line} data-chosen={rule.chosen ? '' : undefined}>
      {rule.lead && <span className={styles[rule.lead.kind]}>{rule.lead.label}</span>}
      <span className={styles.body}>
        {rule.flavor && <><i className={styles.flavor}>{rule.flavor}</i> — </>}
        <Parts parts={rule.parts} card={card} />
        {rule.modes.length > 0 && (
          <ul className={styles.modes}>
            {rule.modes.map((mode, index) => <li key={index}><Parts parts={mode} card={card} /></li>)}
          </ul>
        )}
      </span>
    </span>
  );
}

/** A card's rules lines, one per paragraph. */
export function RulesText({ lines, card, className }: {
  lines: readonly string[];
  card?: Pick<CardView, 'name' | 'displayName'>;
  className?: string;
}) {
  return (
    <ul className={[styles.rules, className].filter(Boolean).join(' ')}>
      {lines.map((line, index) => <li key={index}><RulesLine line={line} card={card} /></li>)}
    </ul>
  );
}
