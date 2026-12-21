import { Trash2 } from 'lucide-react';
import type { ManaAnswer } from '../../core/game/manaAnswers';
import { useDeckAnswers, useDeckManaAnswers } from '../stores/deckAnswers';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { PromptText } from '../ui/PromptText';
import styles from './SavedAnswers.module.css';

const use = (answer: ManaAnswer) => `${answer.activating ? 'activating' : 'casting'} ${answer.spell}`;

/** The answers saved for a deck in its games, given for the player while Settings → Use saved deck answers is on. */
export function SavedAnswersDialog({ open, onOpenChange, deckId }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  deckId: string | undefined;
}) {
  const mana = useDeckManaAnswers(deckId);
  const forget = useDeckAnswers((state) => state.forgetMana);
  const sorted = [...mana].sort((a, b) => a.source.localeCompare(b.source) || a.spell.localeCompare(b.spell) || Number(a.activating) - Number(b.activating));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Saved answers"
      description="What this deck's games learned. They're used while Settings → Use saved deck answers is on."
      width="lg"
      footer={<Button variant="decision" onClick={() => onOpenChange(false)}>Done</Button>}
    >
      <h3 className={styles.heading}>Restricted mana</h3>
      {sorted.length === 0
        ? <p className={styles.empty}>None yet.</p>
        : (
          <ul className={styles.list}>
            {sorted.map((answer) => (
              <li key={`${answer.source}\n${answer.spell}\n${answer.activating}`} className={styles.row}>
                <span className={styles.what}>
                  <span><strong>{answer.source}</strong>: {answer.pays ? 'pays for' : "doesn't pay for"} {use(answer)}</span>
                  <small><PromptText text={answer.ability} /></small>
                </span>
                <Button variant="quiet" size="sm" aria-label={`Forget ${answer.source} for ${use(answer)}`} onClick={() => deckId && forget(deckId, answer)}>
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
    </Dialog>
  );
}
