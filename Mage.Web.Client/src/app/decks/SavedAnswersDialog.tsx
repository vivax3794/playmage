import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ManaAnswer } from '../../core/game/manaAnswers';
import type { CardView } from '../../protocol/generated/views';
import { ArrangeRows, type ArrangeItem } from '../match/ArrangePanel';
import { StackPicture } from '../match/TriggerOrderPanel';
import { useDeckAnswers, useDeckManaAnswers, useDeckSeenTriggers, useDeckTriggerOrder } from '../stores/deckAnswers';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { PromptText } from '../ui/PromptText';
import styles from './SavedAnswers.module.css';

type Tab = 'triggers' | 'mana';

const TABS: Record<Tab, string> = { triggers: 'Trigger order', mana: 'Restricted mana' };

const use = (answer: ManaAnswer) => `${answer.activating ? 'activating' : 'casting'} ${answer.spell}`;

/** A saved trigger drawn from what was kept of it, or from its text alone when nothing was. */
function triggerItem(effect: string, seen: Record<string, CardView>): ArrangeItem {
  return { card: seen[effect] ?? ({ id: effect, name: effect, rules: [effect], isAbility: true } as CardView), name: effect };
}

/** The answers saved for a deck in its games, given for the player while Settings → Use saved deck answers is on. */
export function SavedAnswersDialog({ open, onOpenChange, deckId }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  deckId: string | undefined;
}) {
  const [tab, setTab] = useState<Tab>('triggers');
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Saved answers"
      description="What this deck's games learned. They're used while Settings → Use saved deck answers is on."
      width="lg"
      footer={<Button variant="decision" onClick={() => onOpenChange(false)}>Done</Button>}
    >
      <div className={styles.tabs} role="tablist" aria-label="Saved answers">
        {(Object.keys(TABS) as Tab[]).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`saved-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="saved-panel"
            className={styles.tab}
            onClick={() => setTab(id)}
          >
            {TABS[id]}
          </button>
        ))}
      </div>
      <div id="saved-panel" role="tabpanel" aria-labelledby={`saved-tab-${tab}`}>
        {tab === 'triggers' ? <TriggerOrder deckId={deckId} /> : <ManaAnswers deckId={deckId} />}
      </div>
    </Dialog>
  );
}

/** The deck's trigger order, and the triggers its games have shown that aren't in it, to add. */
function TriggerOrder({ deckId }: { deckId: string | undefined }) {
  const order = useDeckTriggerOrder(deckId);
  const seen = useDeckSeenTriggers(deckId);
  const setOrder = useDeckAnswers((state) => state.setTriggerOrder);
  const forgetSeen = useDeckAnswers((state) => state.forgetSeen);
  const ordered = new Set(order);
  const suggested = Object.keys(seen).filter((effect) => !ordered.has(effect));
  const items = Object.fromEntries([...order, ...suggested].map((effect) => [effect, triggerItem(effect, seen)]));
  return (
    <>
      <p className={styles.empty}>
        When these trigger together, the leftmost goes on the stack first, so the rightmost resolves first. Drag to
        reorder; click a trigger to move it between the order and the ones seen.
      </p>
      <ArrangeRows
        compact
        piles={[
          { key: 'top', label: 'Order', anchor: <StackPicture />, empty: 'Nothing ordered yet.' },
          { key: 'aside', label: "Seen in this deck's games", unordered: true, empty: 'Your triggers show up here once they happen in a game with this deck.' },
        ]}
        value={{ top: order, aside: suggested }}
        onChange={(piles) => deckId && setOrder(deckId, piles.top)}
        items={items}
        sleeve=""
      />
      {suggested.length > 0 && (
        <Button variant="quiet" size="sm" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => deckId && forgetSeen(deckId)}>
          Forget the ones seen
        </Button>
      )}
    </>
  );
}

function ManaAnswers({ deckId }: { deckId: string | undefined }) {
  const mana = useDeckManaAnswers(deckId);
  const forget = useDeckAnswers((state) => state.forgetMana);
  const sorted = [...mana].sort((a, b) => a.source.localeCompare(b.source) || a.spell.localeCompare(b.spell) || Number(a.activating) - Number(b.activating));
  if (sorted.length === 0) return <p className={styles.empty}>None yet.</p>;
  return (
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
  );
}
