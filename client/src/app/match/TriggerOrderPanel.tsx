import { Layers } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { triggerLabel } from '../../core/game/autoAnswer';
import { triggerGroups } from '../../core/game/triggerOrder';
import type { CardView } from '../../protocol/generated/views';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { ArrangePanel, type ArrangeItem } from './ArrangePanel';
import './matchMessages';
import shared from './Overlays.module.css';
import styles from './TriggerOrderPanel.module.css';

/** The stack triggers go onto, sized like a card, beside an order of triggers. */
export function StackPicture() {
  const t = useT();
  return (
    <div className={styles.stack} role="img" aria-label={t('match.triggers.stack')}>
      <Layers size={44} aria-hidden="true" />
      <span>{t('match.triggers.stack')}</span>
    </div>
  );
}

/**
 * Simultaneous triggers ordered at once, beside the stack they go onto: the leftmost goes on first, so the rightmost
 * resolves first. Identical triggers move as one card unless the player splits them.
 */
export function TriggerOrderPanel({ ids, cards, sleeve, peeking, onPeekChange, onConfirm, canRemember = false, footer }: {
  /** the triggers, in the order to start from */
  ids: string[];
  cards: Record<string, CardView>;
  sleeve: string;
  peeking: boolean;
  onPeekChange(peeking: boolean): void;
  /** the first goes on the stack first; `remember`: save the order for the deck */
  onConfirm(order: string[], remember: boolean): void;
  /** offer to save the order for the deck */
  canRemember?: boolean;
  footer?: ReactNode;
}) {
  const t = useT();
  const [grouped, setGrouped] = useState(true);
  const [remember, setRemember] = useState(true);
  const groups = triggerGroups(ids, cards, grouped);
  const items = Object.fromEntries([...groups].filter(([id]) => cards[id]).map(([id, members]): [string, ArrangeItem] => {
    const name = triggerLabel(cards[id]);
    return [id, { card: cards[id], name: members.length > 1 ? t('match.triggers.group', { name, count: members.length }) : name, count: members.length }];
  }));
  const stack = <StackPicture />;
  const canGroup = groups.size < ids.length || !grouped;
  return (
    <ArrangePanel
      key={String(grouped)}
      title={t('match.triggers.title')}
      hint={t('match.triggers.hint')}
      piles={[{ key: 'top', label: t('match.triggers.pile'), anchor: stack }]}
      initial={{ top: [...groups.keys()], aside: [] }}
      items={items}
      sleeve={sleeve}
      peeking={peeking}
      onPeekChange={onPeekChange}
      onConfirm={(arranged) => onConfirm(arranged.top.flatMap((id) => groups.get(id) ?? [id]), canRemember && remember)}
      header={canGroup && (
        <Button variant="quiet" size="sm" aria-pressed={grouped} onClick={() => setGrouped(!grouped)}>{t('match.triggers.grouped')}</Button>
      )}
      footer={(
        <>
          {footer}
          {canRemember && (
            <label className={shared.remember}>
              <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              {t('match.triggers.remember')}
            </label>
          )}
        </>
      )}
    />
  );
}
