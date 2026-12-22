import { useLayoutEffect, useMemo, useRef } from 'react';
import type { CardView, GameView } from '../../protocol/generated/views';
import { isStackAbility } from '../../core/game/cards';
import { stackSourceId } from '../../core/game/promptSource';
import { chosenModes, describeStackTargets } from '../../core/game/stackTargets';
import { castHalf } from '../../core/game/castHalf';
import { usePrintingFaces } from '../../core/images/useCardImage';
import { AbilityCard, ModesCard, StoryCard } from '../ui/AbilityCard';
import { ScanHalf } from '../ui/ScanHalf';
import { useAbilityHalf } from './abilityHalf';
import { CardFace } from '../ui/CardFace';
import { useCardStyleFxMode } from '../ui/cardTreatments/TableLightContext';
import { zoneKeys } from './boardModel';
import { useFlip } from './flip';
import { isMatchObjectKey, preventMatchObjectMouseFocus } from './keyboard';
import { useMatchUi } from './matchUi';
import styles from './StackZone.module.css';

export interface StackZoneProps {
  /** top of the stack first */
  items: CardView[];
  view?: GameView | null;
  clickable: ReadonlySet<string>;
  selected: ReadonlySet<string>;
  sleeveOf(card: CardView): string;
  onClick(id: string): void;
  /** opponents' spells fly in from their hidden hand */
  originOf(card: CardView): string | undefined;
}

/**
 * Spells and abilities waiting to resolve, in a column at the right of the table: the oldest at the top, each showing
 * its name bar, down to the one that resolves next, shown whole. A tall stack scrolls.
 */
export function StackZone({ items, view, clickable, selected, sleeveOf, onClick, originOf }: StackZoneProps) {
  // a spell keeps its card's identity (abilities have no card of their own): it is the card that left the hand
  const keys = useMemo(() => zoneKeys(items.map((item) => (isStackAbility(item) ? { id: item.id } : item))), [items]);
  const hoveredStackId = useMatchUi((state) => state.hoveredStackId);
  const focused = (hoveredStackId ? items.find((item) => item.id === hoveredStackId) : null) ?? items[0] ?? null;
  const summary = useMemo(() => describeStackTargets(focused, view), [focused, view]);
  const list = useRef<HTMLOListElement>(null);
  // the object that resolves next sits at the bottom of the column: keep it in view as the stack grows
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [items.length]);
  if (items.length === 0) return null;
  const showTargets = summary.hasModes || summary.targetCount >= 2;
  return (
    <section className={styles.zone} aria-label={`Stack, ${items.length} ${items.length === 1 ? 'object' : 'objects'}`}>
      <h2 className={styles.label}>Stack</h2>
      <ol ref={list} className={styles.list}>
        {items.map((item, index) => ({ item, index })).reverse().map(({ item, index }) => (
          <StackItem
            key={keys[index]}
            item={item}
            index={index}
            total={items.length}
            clickable={clickable.has(item.id!)}
            selected={selected.has(item.id!)}
            sleeve={sleeveOf(item)}
            onClick={onClick}
            origin={originOf(item)}
            view={view}
          />
        ))}
      </ol>
      {showTargets && summary.lines.length > 0 && (
        <div className={styles.targetCard} aria-label="Chosen modes and targets">
          <ul className={styles.targetList}>
            {summary.lines.map((line, idx) => (
              <li key={idx} className={styles.targetRow}>
                {line.index !== null && <span className={styles.targetNum}>{line.index}</span>}
                <span className={styles.targetBody}>
                  {line.effect && <span className={styles.targetEffect}>{line.effect}</span>}
                  {line.targetName && <strong className={styles.targetName}>{line.effect ? `→ ${line.targetName}` : line.targetName}</strong>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function StackItem({ item, index, total, clickable, selected, sleeve, onClick, origin, view }: {
  item: CardView;
  index: number;
  total: number;
  clickable: boolean;
  selected: boolean;
  sleeve: string;
  onClick(id: string): void;
  origin: string | undefined;
  view: GameView | null | undefined;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const fxMode = useCardStyleFxMode();
  const setZoom = useMatchUi((state) => state.setZoom);
  const setSourceHover = useMatchUi((state) => state.setSourceHover);
  const setHoveredStackId = useMatchUi((state) => state.setHoveredStackId);
  const ability = isStackAbility(item) ? item : null;
  const face = ability?.sourceCard ?? item;
  // a retro printing's cast half is found by name among the printing's faces
  const faces = usePrintingFaces(!ability && item.rotate && item.artRect === 'RETRO' ? item : null);
  const half = ability ? null : castHalf(item, faces);
  const sourceHalf = useAbilityHalf(ability, view);
  useFlip(ability ? item.id : (item.cardId ?? item.id), ref, { fallbackOrigin: origin });

  return (
    <li
      ref={ref}
      className={[styles.item, index === 0 ? styles.top : '', clickable ? styles.clickable : '', selected ? styles.selected : ''].join(' ')}
      style={{ zIndex: total - index, ['--i' as string]: index }}
      onPointerEnter={(event) => {
        setZoom({ card: item, x: event.clientX, y: event.clientY, sleeve, peek: true });
        // an ability marks the permanent it comes from: which of two Guiding Hydras it belongs to (#227)
        setSourceHover(stackSourceId(item));
        setHoveredStackId(item.id ?? null);
      }}
      onPointerLeave={() => {
        setZoom(null);
        setSourceHover(null);
        setHoveredStackId(null);
      }}
      onClick={() => clickable && onClick(item.id!)}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : -1}
      onMouseDown={preventMatchObjectMouseFocus}
      onKeyDown={(event) => {
        if (clickable && isMatchObjectKey(event.nativeEvent)) {
          event.preventDefault();
          onClick(item.id!);
        }
      }}
      data-object-id={item.id}
      data-covered={index > 0 || undefined}
      aria-label={`${ability ? 'Ability of ' : ''}${sourceHalf?.name ?? face.name}${index === 0 ? ', resolves next' : ''}`}
    >
      {ability
        ? <AbilityCard ability={item} half={sourceHalf} sleeve={sleeve} />
        : chosenModes(item).length > 0
          ? <ModesCard spell={item} sleeve={sleeve} />
          : half?.kind === 'story'
            ? <StoryCard spell={item} sleeve={sleeve} />
            : half?.kind === 'scan'
              ? <ScanHalf spell={item} half={half} sleeve={sleeve} />
              : <CardFace card={face} sleeve={sleeve} size="normal" entering={fxMode !== 'still'} />}
      {index === 0 && <span className={styles.next}>Resolving next</span>}
    </li>
  );
}
