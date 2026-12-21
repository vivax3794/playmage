import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { LibraryAsk } from '../../core/game/libraryOrder';
import type { CardView } from '../../protocol/generated/views';
import { useT, type MessageKey } from '../i18n';
import { Button } from '../ui/Button';
import { CardFace } from '../ui/CardFace';
import './matchMessages';
import { useMatchUi } from './matchUi';
import { useStage } from './stageContext';
import { useChoiceKeyboard } from './useChoiceKeyboard';
import shared from './Overlays.module.css';
import styles from './LibraryOrderPanel.module.css';

type PileKey = 'top' | 'aside';

/** Where a card goes: into `pile`, before the card `before` (null: at its end). */
interface Spot {
  pile: PileKey;
  before: string | null;
}

/** the library, drawn as its back */
const LIBRARY = { id: 'library' } as CardView;
/** how far, in stage pixels, a press moves before it is a drag rather than a click */
const DRAG_THRESHOLD = 8;

/** Moves `id` to `spot`, out of wherever it was. */
function moved(piles: Record<PileKey, string[]>, id: string, spot: Spot): Record<PileKey, string[]> {
  const next = { top: piles.top.filter((each) => each !== id), aside: piles.aside.filter((each) => each !== id) };
  const at = spot.before === null ? -1 : next[spot.pile].indexOf(spot.before);
  next[spot.pile] = at < 0 ? [...next[spot.pile], id] : [...next[spot.pile].slice(0, at), id, ...next[spot.pile].slice(at)];
  return next;
}

/** The spot under the pointer: the pile it is over, before the first other card whose middle is right of it. */
function spotAt(x: number, y: number, held: HTMLElement): Spot | null {
  const under = (document.elementsFromPoint?.(x, y) ?? []).filter((element) => !held.contains(element));
  const pile = under.map((element) => element.closest<HTMLElement>('[data-pile]')).find(Boolean);
  if (!pile) return null;
  const slots = [...pile.querySelectorAll<HTMLElement>('[data-slot]')].filter((slot) => slot !== held);
  const next = slots.find((slot) => {
    const box = slot.getBoundingClientRect();
    return x < box.left + box.width / 2;
  });
  return { pile: pile.dataset.pile as PileKey, before: next?.dataset.slot ?? null };
}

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
  const keyboard = useChoiceKeyboard(!peeking);
  const stage = useStage();
  const setZoom = useMatchUi((state) => state.setZoom);
  // left to right, deepest first: the cards come top of the library first
  const [piles, setPiles] = useState<Record<PileKey, string[]>>({ top: [...ask.cards].reverse(), aside: [] });
  // the card held, where its copy floats on screen and where it would land
  const [drag, setDrag] = useState<{ id: string; left: number; top: number; width: number; spot: Spot | null } | null>(null);
  // the gesture lives in a ref: pointer events can arrive faster than React re-renders
  const gesture = useRef<{ id: string; x: number; y: number; grabX: number; grabY: number; width: number; moved: boolean } | null>(null);
  // a drag ends with a click on the card it held: that click isn't a move to the other pile
  const dragged = useRef(false);
  const split = ask.kind === 'split';

  if (peeking) {
    return (
      <div className={shared.peek}>
        <Button variant="decision" onClick={() => onPeekChange(false)}>{t('match.library.backToChoice')}</Button>
      </div>
    );
  }

  const title = ask.kind === 'split'
    ? t(ask.aside === 'bottom' ? 'match.library.title.scry' : 'match.library.title.surveil', { count: ask.cards.length })
    : t(ask.pile === 'top' ? 'match.library.title.top' : 'match.library.title.bottom');
  const label = (pile: PileKey): MessageKey => {
    if (pile === 'aside') return ask.kind === 'split' && ask.aside === 'graveyard' ? 'match.library.pile.graveyard' : 'match.library.pile.bottom';
    return ask.kind === 'order' && ask.pile === 'bottom' ? 'match.library.pile.bottom' : 'match.library.pile.top';
  };
  const shift = (pile: PileKey, id: string, by: -1 | 1) => setPiles((current) => {
    const list = [...current[pile]];
    const at = list.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= list.length) return current;
    [list[at], list[to]] = [list[to], list[at]];
    return { ...current, [pile]: list };
  });

  const onPointerDown = (id: string) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const face = event.currentTarget.querySelector('[data-choice]')?.getBoundingClientRect();
    gesture.current = {
      id,
      x: event.clientX,
      y: event.clientY,
      grabX: event.clientX - (face?.left ?? event.clientX),
      grabY: event.clientY - (face?.top ?? event.clientY),
      width: face?.width ?? 0,
      moved: false,
    };
    dragged.current = false;
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (!current) return;
    const distance = Math.hypot(event.clientX - current.x, event.clientY - current.y) / stage.scale;
    if (!current.moved && distance < DRAG_THRESHOLD) return;
    if (!current.moved) setZoom(null);
    current.moved = true;
    setDrag({
      id: current.id,
      left: event.clientX - current.grabX,
      top: event.clientY - current.grabY,
      width: current.width,
      spot: spotAt(event.clientX, event.clientY, event.currentTarget),
    });
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!current?.moved) return;
    dragged.current = true;
    const spot = spotAt(event.clientX, event.clientY, event.currentTarget);
    if (spot) setPiles((now) => moved(now, current.id, spot));
    setDrag(null);
  };
  const onPointerCancel = () => {
    gesture.current = null;
    setDrag(null);
  };

  // where the library lies beside a pile: left of the top pile, right of the bottom one, none by the graveyard
  const libraryAt = (pile: PileKey): 'left' | 'right' | null => {
    if (pile === 'aside') return ask.kind === 'split' && ask.aside === 'graveyard' ? null : 'right';
    return ask.kind === 'order' && ask.pile === 'bottom' ? 'right' : 'left';
  };
  const library = (
    <div className={styles.library} role="img" aria-label={t('match.library.deck')}>
      <CardFace card={LIBRARY} hidden sleeve={sleeve} size="normal" />
    </div>
  );

  const row = (pile: PileKey) => {
    const other: PileKey = pile === 'top' ? 'aside' : 'top';
    const list = piles[pile];
    const at = libraryAt(pile);
    const landing = drag?.spot?.pile === pile ? drag.spot : null;
    return (
      <section className={styles.pile} aria-label={t(label(pile))} data-pile={pile}>
        <h3 className={styles.pileTitle}>{t(label(pile))}</h3>
        <div className={styles.lane}>
          {at === 'left' && library}
          <ol className={[styles.row, at === 'right' ? styles.towardRight : ''].join(' ')}>
            {list.length === 0 && !landing && <li className={styles.empty}>{t('match.library.empty')}</li>}
            {list.map((id, index) => {
              const card = cards[id];
              const name = card?.name ?? '';
              const position = { name, position: index + 1, count: list.length };
              const held = drag?.id === id ? drag : null;
              return [
                landing?.before === id && <li key={`${id}-marker`} className={styles.marker} aria-hidden="true" />,
                <li
                  key={id}
                  data-slot={id}
                  className={[styles.slot, held ? styles.held : ''].join(' ')}
                  onPointerDown={onPointerDown(id)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                >
                  <button
                    type="button"
                    data-choice
                    className={[shared.pick, styles.card, split ? shared.pickable : ''].join(' ')}
                    aria-label={split ? t('match.library.card.move', { ...position, pile: t(label(other)) }) : t('match.library.card', position)}
                    onClick={() => {
                      if (dragged.current) {
                        dragged.current = false;
                        return;
                      }
                      if (split) setPiles((current) => moved(current, id, { pile: other, before: null }));
                    }}
                    onPointerEnter={(event) => {
                      if (card && event.pointerType !== 'touch' && !drag) setZoom({ card, x: event.clientX, y: event.clientY, sleeve, anchor: event.currentTarget });
                    }}
                    onPointerLeave={() => setZoom(null)}
                  >
                    {card && <CardFace card={card} sleeve={sleeve} size="normal" />}
                  </button>
                  <span className={styles.arrows}>
                    <Button variant="quiet" size="sm" aria-label={t('match.library.earlier', { name })} disabled={index === 0} onClick={() => shift(pile, id, -1)}>
                      <ChevronLeft size={18} aria-hidden="true" />
                    </Button>
                    <Button variant="quiet" size="sm" aria-label={t('match.library.later', { name })} disabled={index === list.length - 1} onClick={() => shift(pile, id, 1)}>
                      <ChevronRight size={18} aria-hidden="true" />
                    </Button>
                  </span>
                </li>,
              ];
            })}
            {landing && landing.before === null && <li className={styles.marker} aria-hidden="true" />}
          </ol>
          {at === 'right' && library}
        </div>
      </section>
    );
  };

  return (
    <div ref={keyboard} tabIndex={-1} className={shared.scrim} role="dialog" aria-modal="true" aria-label={title}>
      <div className={[shared.panel, shared.panelWide].join(' ')}>
        <header className={shared.panelHead}>
          <h2 className={shared.panelTitle}>{title}</h2>
          <Button variant="quiet" size="sm" onClick={() => onPeekChange(true)}>{t('match.library.seeBoard')}</Button>
        </header>
        <p className={shared.panelText}>{t(split ? 'match.library.hint.split' : 'match.library.hint.order')}</p>
        {row('top')}
        {split && row('aside')}
        <footer className={shared.panelFoot}>
          <Button data-primary variant="decision" size="lg" onClick={() => onConfirm([...piles.top].reverse(), [...piles.aside].reverse())}>{t('match.library.done')}</Button>
        </footer>
      </div>
      {/* the held card floats above the scaled stage and the rows that would clip it, in screen pixels */}
      {drag && cards[drag.id] && createPortal(
        <div className={styles.ghost} style={{ left: drag.left, top: drag.top, width: drag.width }} aria-hidden="true">
          <CardFace card={cards[drag.id]} sleeve={sleeve} size="normal" />
        </div>,
        document.body,
      )}
    </div>
  );
}
