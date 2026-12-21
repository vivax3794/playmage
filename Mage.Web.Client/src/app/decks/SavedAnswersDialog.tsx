import { Trash2 } from 'lucide-react';
import { useDeckAnswers, useDeckManaAnswers } from '../stores/deckAnswers';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import styles from './SavedAnswers.module.css';

/** The answers saved for a deck in its games, given for the player while Settings → Use saved deck answers is on. */
export function SavedAnswersDialog({ open, onOpenChange, deckId }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  deckId: string | undefined;
}) {
  const mana = useDeckManaAnswers(deckId);
  const forget = useDeckAnswers((state) => state.forgetMana);
  const sorted = [...mana].sort((a, b) => a.source.localeCompare(b.source) || a.spell.localeCompare(b.spell));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Saved answers"
      description="Answers you saved while playing this deck. Its games give them for you while Settings → Use saved deck answers is on."
      width="lg"
      footer={<Button variant="decision" onClick={() => onOpenChange(false)}>Done</Button>}
    >
      <h3 className={styles.heading}>Restricted mana</h3>
      {sorted.length === 0
        ? <p className={styles.empty}>None yet. When auto-pay tries mana like Eldrazi Temple's {'{C}{C}'} for a spell, what it finds is saved here.</p>
        : (
          <ul className={styles.list}>
            {sorted.map((answer) => (
              <li key={`${answer.source}\n${answer.spell}`} className={styles.row}>
                <span className={styles.what}>
                  <span><strong>{answer.source}</strong> for <strong>{answer.spell}</strong></span>
                  <small>{answer.pays ? 'Its restricted mana pays: tapped first' : "Its restricted mana can't pay: tapped last, for its other mana"}</small>
                </span>
                <Button
                  variant="quiet"
                  size="sm"
                  aria-label={`Forget ${answer.source} for ${answer.spell}`}
                  onClick={() => deckId && forget(deckId, answer.source, answer.spell)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
    </Dialog>
  );
}
