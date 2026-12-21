import type { LibraryAsk } from '../../core/game/libraryOrder';
import type { CardView } from '../../protocol/generated/views';
import { useT } from '../i18n';
import { CardFace } from '../ui/CardFace';
import { ArrangePanel, type ArrangeItem, type ArrangePile } from './ArrangePanel';
import './matchMessages';

/** the library, drawn as its back */
const LIBRARY = { id: 'library' } as CardView;

/**
 * Scry, surveil, or a pile put back on the library in any order, arranged at once. As on Arena, each pile lies
 * beside a picture of the library and goes onto it from the card nearest it: the top pile right of the library
 * (the rightmost ends up on top), the bottom pile left of it (the leftmost ends up deepest). In both, further left
 * is deeper. The server's one-card-at-a-time questions are answered from it (core/game/libraryOrder).
 */
export function LibraryOrderPanel({ ask, cards, sleeve, peeking, onPeekChange, onConfirm }: {
  ask: LibraryAsk;
  cards: Record<string, CardView>;
  sleeve: string;
  peeking: boolean;
  onPeekChange(peeking: boolean): void;
  /** the piles as arranged, top of the library first: `top` stays (or is the one pile), `aside` goes */
  onConfirm(top: string[], aside: string[]): void;
}) {
  const t = useT();
  const library = (
    <div role="img" aria-label={t('match.library.deck')}>
      <CardFace card={LIBRARY} hidden sleeve={sleeve} size="normal" />
    </div>
  );
  const bottom: ArrangePile = { key: 'aside', label: t('match.library.pile.bottom'), anchor: library, anchorAt: 'right' };
  const piles: ArrangePile[] = ask.kind === 'order'
    ? [ask.pile === 'top' ? { key: 'top', label: t('match.library.pile.top'), anchor: library } : { ...bottom, key: 'top' }]
    : [
        { key: 'top', label: t('match.library.pile.top'), anchor: library },
        ask.aside === 'bottom' ? bottom : { key: 'aside', label: t('match.library.pile.graveyard') },
      ];
  const title = ask.kind === 'split'
    ? t(ask.aside === 'bottom' ? 'match.library.title.scry' : 'match.library.title.surveil', { count: ask.cards.length })
    : t(ask.pile === 'top' ? 'match.library.title.top' : 'match.library.title.bottom');
  const items = Object.fromEntries(ask.cards.filter((id) => cards[id]).map((id): [string, ArrangeItem] => [id, { card: cards[id], name: cards[id].name ?? '' }]));
  return (
    <ArrangePanel
      title={title}
      hint={t(ask.kind === 'split' ? 'match.library.hint.split' : 'match.library.hint.order')}
      piles={piles}
      // left to right, deepest first: the cards come top of the library first
      initial={{ top: [...ask.cards].reverse(), aside: [] }}
      items={items}
      sleeve={sleeve}
      peeking={peeking}
      onPeekChange={onPeekChange}
      onConfirm={(arranged) => onConfirm([...arranged.top].reverse(), [...arranged.aside].reverse())}
    />
  );
}
