import { useT } from '../i18n';
import type { RosterDeck } from '../stores/decks';
import { MIRROR_DECK, SKILLS, type AiSeat } from './aiSeats';
import styles from './TablesScreen.module.css';

const AI_LABEL: Record<string, 'tables.ai.type.mad' | 'tables.ai.type.monteCarlo'> = {
  COMPUTER_MAD: 'tables.ai.type.mad',
  COMPUTER_MONTE_CARLO: 'tables.ai.type.monteCarlo',
};

/** One row per AI seat: its skill, its deck, and which AI when the server has more than one. */
export function AiSeatFields({ seats, ais, decks, onChange }: {
  seats: AiSeat[];
  ais: string[];
  decks: RosterDeck[];
  onChange(index: number, patch: Partial<AiSeat>): void;
}) {
  const t = useT();
  return (
    <fieldset className={styles.aiSeats}>
      <legend>{t('tables.ai.seats')}</legend>
      <p className={styles.aiHint}>{t('tables.ai.skillHint')}</p>
      {seats.map((seat, index) => {
        const name = t('tables.ai.seat', { n: index + 1 });
        return (
          <div key={index} className={styles.aiSeat}>
            <span className={styles.aiName}>{name}</span>
            {ais.length > 1 && (
              <select aria-label={t('tables.ai.typeOf', { name })} value={seat.type} onChange={(event) => onChange(index, { type: event.target.value })}>
                {ais.map((type) => <option key={type} value={type}>{AI_LABEL[type] ? t(AI_LABEL[type]) : type}</option>)}
              </select>
            )}
            <select aria-label={t('tables.ai.skillOf', { name })} value={seat.skill} onChange={(event) => onChange(index, { skill: Number(event.target.value) })}>
              {SKILLS.map((skill) => <option key={skill} value={skill}>{t('tables.ai.skill', { skill })}</option>)}
            </select>
            <select aria-label={t('tables.ai.deckOf', { name })} value={seat.deck ?? ''} onChange={(event) => onChange(index, { deck: event.target.value || null })}>
              <option value="">{t('tables.ai.deck.random')}</option>
              <option value={MIRROR_DECK}>{t('tables.ai.deck.mirror')}</option>
              {decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}
            </select>
          </div>
        );
      })}
    </fieldset>
  );
}
