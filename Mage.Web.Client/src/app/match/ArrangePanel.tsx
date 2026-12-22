import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { isStackAbility } from '../../core/game/cards';
import type { CardView } from '../../protocol/generated/views';
import { useT } from '../i18n';
import { AbilityCard } from '../ui/AbilityCard';
import { Button } from '../ui/Button';
import { CardFace } from '../ui/CardFace';
import './matchMessages';
import { useMatchUi } from './matchUi';
import { useStage } from './stageContext';
import { useChoiceKeyboard } from './useChoiceKeyboard';
import shared from './Overlays.module.css';
import styles from './ArrangePanel.module.css';

export type PileKey = 'top' | 'aside';
export type Piles = Record<PileKey, string[]>;

export interface ArrangePile {
  key: PileKey;
  label: string;
  /** what the pile goes onto (the library, the stack), drawn beside it */
  anchor?: ReactNode;
  anchorAt?: 'left' | 'right';
  /** shown while the pile is empty */
  empty?: string;
  /** a pile whose order means nothing: no arrows */
  unordered?: boolean;
}

export interface ArrangeItem {
  card: CardView;
  name: string;
  /** copies moving as one */
  count?: number;
}

/** Where an item goes: into `pile`, before the item `before` (null: at its end). */
interface Spot {
  pile: PileKey;
  before: string | null;
}

/** how far, in stage pixels, a press moves before it is a drag rather than a click */
const DRAG_THRESHOLD = 8;

/** Moves `id` to `spot`, out of wherever it was. */
function moved(piles: Piles, id: string, spot: Spot): Piles {
  const next = { top: piles.top.filter((each) => each !== id), aside: piles.aside.filter((each) => each !== id) };
  const at = spot.before === null ? -1 : next[spot.pile].indexOf(spot.before);
  next[spot.pile] = at < 0 ? [...next[spot.pile], id] : [...next[spot.pile].slice(0, at), id, ...next[spot.pile].slice(at)];
  return next;
}

/** The spot under the pointer: the pile it is over, before the first other item whose middle is right of it. */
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

function Face({ card, sleeve }: { card: CardView; sleeve: string }) {
  return isStackAbility(card) ? <AbilityCard ability={card} sleeve={sleeve} /> : <CardFace card={card} sleeve={sleeve} size="normal" />;
}

/**
 * Cards (or abilities) in one or two rows, each beside what it goes onto. With two rows, a click moves a card to the
 * other; dragging, or a card's arrows, orders them.
 */
export function ArrangeRows({ piles: rows, value: piles, onChange, items, sleeve, compact = false }: {
  piles: ArrangePile[];
  value: Piles;
  onChange(piles: Piles): void;
  items: Record<string, ArrangeItem>;
  sleeve: string;
  /** smaller cards, for a dialog rather than the table */
  compact?: boolean;
}) {
  const t = useT();
  const stage = useStage();
  const setZoom = useMatchUi((state) => state.setZoom);
  // the item held, where its copy floats on screen and where it would land
  const [drag, setDrag] = useState<{ id: string; left: number; top: number; width: number; spot: Spot | null } | null>(null);
  // the gesture lives in a ref: pointer events can arrive faster than React re-renders
  const gesture = useRef<{ id: string; x: number; y: number; grabX: number; grabY: number; width: number; moved: boolean } | null>(null);
  // a drag ends with a click on the item it held: that click isn't a move to the other pile
  const dragged = useRef(false);
  const split = rows.length > 1;

  const shift = (pile: PileKey, id: string, by: -1 | 1) => {
    const list = [...piles[pile]];
    const at = list.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= list.length) return;
    [list[at], list[to]] = [list[to], list[at]];
    onChange({ ...piles, [pile]: list });
  };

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
    if (spot && (split || spot.pile === 'top')) onChange(moved(piles, current.id, spot));
    setDrag(null);
  };
  const onPointerCancel = () => {
    gesture.current = null;
    setDrag(null);
  };

  const row = ({ key: pile, label, anchor, anchorAt, empty, unordered = false }: ArrangePile) => {
    const other = rows.find((each) => each.key !== pile);
    const list = piles[pile];
    const landing = drag?.spot?.pile === pile ? drag.spot : null;
    const side = anchor ? anchorAt ?? 'left' : null;
    return (
      <section key={pile} className={styles.pile} aria-label={label} data-pile={pile}>
        <h3 className={styles.pileTitle}>{label}</h3>
        <div className={styles.lane}>
          {side === 'left' && <div className={styles.anchor}>{anchor}</div>}
          <ol className={[styles.row, side === 'right' ? styles.towardRight : ''].join(' ')}>
            {list.length === 0 && !landing && <li className={styles.empty}>{empty ?? t('match.arrange.empty')}</li>}
            {list.map((id, index) => {
              const item = items[id];
              const name = item?.name ?? '';
              const position = { name, position: index + 1, count: list.length };
              return [
                landing?.before === id && <li key={`${id}-marker`} className={styles.marker} aria-hidden="true" />,
                <li
                  key={id}
                  data-slot={id}
                  className={[styles.slot, drag?.id === id ? styles.held : ''].join(' ')}
                  onPointerDown={onPointerDown(id)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                >
                  <button
                    type="button"
                    data-choice
                    className={[shared.pick, styles.card, other ? shared.pickable : '', (item?.count ?? 1) > 1 ? styles.group : ''].join(' ')}
                    aria-label={other ? t('match.arrange.card.move', { ...position, pile: other.label }) : t('match.arrange.card', position)}
                    onClick={() => {
                      if (dragged.current) {
                        dragged.current = false;
                        return;
                      }
                      if (other) onChange(moved(piles, id, { pile: other.key, before: null }));
                    }}
                    onPointerEnter={(event) => {
                      if (item && event.pointerType !== 'touch' && !drag) setZoom({ card: item.card, x: event.clientX, y: event.clientY, sleeve, anchor: event.currentTarget });
                    }}
                    onPointerLeave={() => setZoom(null)}
                  >
                    {item && <Face card={item.card} sleeve={sleeve} />}
                    {(item?.count ?? 1) > 1 && <span className={styles.count} aria-hidden="true">×{item.count}</span>}
                  </button>
                  {!unordered && (
                    <span className={styles.arrows}>
                      <Button variant="quiet" size="sm" aria-label={t('match.arrange.earlier', { name })} disabled={index === 0} onClick={() => shift(pile, id, -1)}>
                        <ChevronLeft size={18} aria-hidden="true" />
                      </Button>
                      <Button variant="quiet" size="sm" aria-label={t('match.arrange.later', { name })} disabled={index === list.length - 1} onClick={() => shift(pile, id, 1)}>
                        <ChevronRight size={18} aria-hidden="true" />
                      </Button>
                    </span>
                  )}
                </li>,
              ];
            })}
            {landing && landing.before === null && <li className={styles.marker} aria-hidden="true" />}
          </ol>
          {side === 'right' && <div className={styles.anchor}>{anchor}</div>}
        </div>
      </section>
    );
  };

  const held = drag ? items[drag.id] : undefined;
  return (
    <div className={[styles.rows, compact ? styles.compact : ''].join(' ')}>
      {rows.map(row)}
      {/* the held card floats above the scaled stage and the rows that would clip it, in screen pixels */}
      {drag && held && createPortal(
        <div className={styles.ghost} style={{ left: drag.left, top: drag.top, width: drag.width }} aria-hidden="true">
          <Face card={held.card} sleeve={sleeve} />
        </div>,
        document.body,
      )}
    </div>
  );
}

/** ArrangeRows as a decision on the table: arranged from `initial`, given back on Done. */
export function ArrangePanel({ title, hint, piles: rows, initial, items, sleeve, peeking, onPeekChange, onConfirm, header, footer }: {
  title: string;
  hint: string;
  piles: ArrangePile[];
  initial: Piles;
  items: Record<string, ArrangeItem>;
  sleeve: string;
  peeking: boolean;
  onPeekChange(peeking: boolean): void;
  /** the rows as arranged, left to right */
  onConfirm(piles: Piles): void;
  header?: ReactNode;
  footer?: ReactNode;
}) {
  const t = useT();
  const keyboard = useChoiceKeyboard(!peeking);
  const [piles, setPiles] = useState<Piles>(initial);

  if (peeking) {
    return (
      <div className={shared.peek}>
        <Button variant="decision" onClick={() => onPeekChange(false)}>{t('match.arrange.backToChoice')}</Button>
      </div>
    );
  }

  return (
    <div ref={keyboard} tabIndex={-1} className={shared.scrim} role="dialog" aria-modal="true" aria-label={title}>
      <div className={[shared.panel, shared.panelWide].join(' ')}>
        <header className={shared.panelHead}>
          <h2 className={shared.panelTitle}>{title}</h2>
          {header}
          <Button variant="quiet" size="sm" onClick={() => onPeekChange(true)}>{t('match.arrange.seeBoard')}</Button>
        </header>
        <p className={shared.panelText}>{hint}</p>
        <ArrangeRows piles={rows} value={piles} onChange={setPiles} items={items} sleeve={sleeve} />
        <footer className={shared.panelFoot}>
          {footer}
          <Button data-primary variant="decision" size="lg" onClick={() => onConfirm(piles)}>{t('match.arrange.done')}</Button>
        </footer>
      </div>
    </div>
  );
}
