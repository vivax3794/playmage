import { Check, Lock, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { isStackAbility, printsPowerToughness } from '../../core/game/cards';
import { explainCard, splitRules } from '../../core/game/glossary';
import { chosenModes, describeStackTargets } from '../../core/game/stackTargets';
import { cardChanges, changedFrom, type ChangedLine } from '../../core/game/cardChanges';
import { halvesOf } from '../../core/game/cardHalves';
import { landscape, readableTurn } from '../../core/game/cardShape';
import { AbilityCard, ModesCard } from '../ui/AbilityCard';
import { useAbilityHalf } from './abilityHalf';
import { useLookedUpPrinting } from '../decks/cardInfo';
import { showsBackFace } from '../../core/images/imageLinks';
import { CardFace } from '../ui/CardFace';
import { warmCards } from '../ui/imageCache';
import { useT } from '../i18n';
import { useResolvedCardStyle } from '../ui/cardStyles';
import { InteractiveCardStage } from '../ui/cardTreatments/InteractiveCardStage';
import { useCardStyleFxMode } from '../ui/cardTreatments/TableLightContext';
import { PromptText } from '../ui/PromptText';
import { RulesLine } from '../ui/RulesText';
import { useSettings } from '../stores/settings';
import { useMatchUi } from './matchUi';
import { toStagePoint, useStage } from './stageContext';
import { lastPointerType } from './useLongPress';
import styles from './CardZoom.module.css';

const ZOOM_WIDTH = 340;
/** Settings: bigger card zoom, for reading on a small screen (#147) */
const BIG_WIDTH = 440;
/** broadcast: big enough to read on a stream, at the edge of the table */
const LARGE_WIDTH = 520;
const DELAY_MS = 260;
const EDGE = 24;
/** the Mechanics panel beside the card, and the gap between them */
const PANEL_WIDTH = 300;
const LARGE_PANEL_WIDTH = 420;
const PANEL_GAP = 14;

/**
 * The hovered card, large, beside the pointer (after a short delay so sweeping the board stays calm). `large`
 * (watching, for a stream): bigger still, at the edge of the table away from the pointer, where it hides less.
 */
export function CardZoom({ large = false, big = false, view, attackTargets }: {
  large?: boolean;
  big?: boolean;
  view?: GameView | null;
  attackTargets?: ReadonlyMap<string, string>;
}) {
  const zoom = useMatchUi((state) => state.zoom);
  const dragging = useMatchUi((state) => Boolean(state.dragging || state.blockDrag));
  const detailOpen = useMatchUi((state) => !!state.detail);
  const peekHeld = useMatchUi((state) => state.peekHeld);
  const hoverZoom = useSettings((state) => state.settings.hoverZoom);
  const t = useT();
  const stage = useStage();
  const [settled, setSettled] = useState<typeof zoom>(null);
  const hovered = zoom && !dragging && settled === zoom ? zoom.card : null;
  // what the card's keywords and mechanics mean, beside it (an ability on the stack has no card types)
  const terms = useMemo(() => (hovered ? explainCard(isStackAbility(hovered) ? { ...hovered, cardTypes: [] } : hovered).terms : []), [hovered]);

  // the card is placed inside the stage; the column beside it can be taller: lift the column until it fits
  const zoomRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = zoomRef.current;
    if (!element) return;
    const overflow = element.offsetTop + element.offsetHeight - (stage.height - EDGE);
    if (overflow > 0) element.style.top = `${Math.max(EDGE, element.offsetTop - overflow)}px`;
    const column = columnRef.current;
    if (!column) return;
    column.style.top = '0px';
    const below = element.offsetTop + column.offsetHeight - (stage.height - EDGE);
    if (below > 0) column.style.top = `${-Math.min(below, element.offsetTop - EDGE)}px`;
  });

  useEffect(() => {
    if (!zoom || dragging) return;
    // Start decoding the large zoom image the instant the pointer enters, during the 260ms settle delay,
    // so by the time the zoom appears the full-res bitmap is already ready in memory.
    if (!isStackAbility(zoom.card)) {
      warmCards([zoom.card], ['large'], 'high');
      const backFace = (zoom.card as PermanentView).secondCardFace;
      if (backFace && (zoom.card as PermanentView).transformable) warmCards([backFace], ['normal'], 'high');
    }
    const timer = setTimeout(() => setSettled(zoom), DELAY_MS);
    return () => clearTimeout(timer);
  }, [zoom, dragging]);

  // show the hovered card only once the pointer has rested on it
  const shown = zoom && !dragging && settled === zoom ? zoom : null;
  const fxMode = useCardStyleFxMode();
  const resolvedStyle = useResolvedCardStyle(shown && !isStackAbility(shown.card) ? shown.card as PermanentView : undefined);
  const shownPermanent = shown && !isStackAbility(shown.card) && shown.card.id && onBattlefield(view, shown.card.id)
    ? shown.card as PermanentView
    : null;
  const lookedUp = useLookedUpPrinting(shownPermanent);
  const sourceHalf = useAbilityHalf(shown?.card, view);
  const useHeroShader = Boolean(
    resolvedStyle
    && fxMode !== 'still'
    && !showsBackFace(shown?.card ?? {})
    && (resolvedStyle.framed || resolvedStyle.finish !== 'matte' || resolvedStyle.layers.fg),
  );
  // a card that left its place while hovered (cast from hand, died) never reports the pointer leaving it
  // ...or that changed zone under the same id (a spell becoming a permanent): only the hovered element counts
  const element = shown?.anchor
    ?? (shown?.card.id ? stage.element?.querySelector(`[data-object-id="${CSS.escape(shown.card.id)}"]`) : null);
  // a finger doesn't hover: on touch the card opens with a long press instead (the detail view)
  const touch = lastPointerType() === 'touch';
  if (!shown || touch || detailOpen || !element || !element.isConnected || !element.matches(':hover')) return null;
  if (shown.peek && !hoverZoom && !peekHeld) return null;
  const card = shown.card as PermanentView;
  const ability = isStackAbility(shown.card);
  const permanent = !ability && !card.faceDown && !!card.id && onBattlefield(view, card.id);
  // a modal spell as cast shows only its chosen modes; the card as printed goes beside it
  const modal = !ability && chosenModes(card).length > 0;
  // a face-down permanent the player may not look at comes without a name
  const unseen = Boolean(card.faceDown && !card.name);
  // a split card, Room or Adventure card: its rules half by half
  const halves = ability || modal || unseen ? null : halvesOf(card, permanent ? card.original ?? lookedUp : null);
  // a permanent changed from its printing: the scan stays as printed, the column marks what changed (a Room isn't
  // compared: its printing holds both doors)
  const base = permanent && !halves ? changedFrom(card, lookedUp) : null;
  const changes = base ? cardChanges(card, base) : null;
  // a Clone is drawn as what it copies; the card it really is goes beside it (a token copy has no card of its own)
  const itself = permanent && card.copy && card.original && card.original.name !== card.name ? card.original : null;
  // an ability's source, as printed, beside the ability
  const source = isStackAbility(shown.card) && shown.card.sourceCard?.expansionSetCode ? shown.card.sourceCard : null;
  const sourceTurn = source && landscape(source) ? 90 : 0;
  const back = card.secondCardFace;
  const { rules: cardRules, state, hints } = splitRules(card);
  const stickers = permanent ? stickersOf(card, base) : [];
  const facts = [
    ...(card.flipped && card.alternateName ? [t('match.zoom.flippedFrom', { name: card.alternateName })] : []),
    ...state,
    ...details(card, view, attackTargets),
  ];
  const width = large ? LARGE_WIDTH : big ? BIG_WIDTH : ZOOM_WIDTH;
  const height = width * (88 / 63);
  // the scan turned so its text reads the right way up: a sideways card takes a landscape box
  const turn = ability || modal ? 0 : readableTurn(card);
  const sideways = turn === 90 || turn === -90;
  const boxWidth = sideways ? height : width;
  const boxHeight = sideways ? width : height;
  const point = toStagePoint(stage, shown.x, shown.y);
  const pointerRight = point.x > stage.width / 2;
  // a second face sits beside the first: the zoom is that much wider
  const span = (back && card.transformable) || itself || source || modal ? boxWidth + width * 0.62 + 12 : boxWidth;
  const left = large
    ? (pointerRight ? EDGE : stage.width - span - EDGE)
    : pointerRight ? point.x - span - 60 : point.x + 60;
  const top = large
    ? Math.max(EDGE, (stage.height - boxHeight) / 2 - 40)
    : Math.max(EDGE, Math.min(stage.height - boxHeight - EDGE, point.y - boxHeight / 2));

  // the column goes on the side of the card away from the pointer (toward the middle of the table when large)
  const panelWidth = large ? LARGE_PANEL_WIDTH : PANEL_WIDTH;
  const panelRight = large ? pointerRight : !pointerRight;
  const panelLeft = panelRight
    ? Math.min(left + span + PANEL_GAP, stage.width - panelWidth - 8)
    : Math.max(8, left - panelWidth - PANEL_GAP);
  const rulesShown = !ability && !unseen && !!card.name;
  // the type line as it is now, what an effect changed marked
  const types = (changes ?? cardChanges(card, null)).types;
  const cost = (card.manaCostLeftStr ?? []).join('');

  return (
    <div ref={zoomRef} className={[styles.zoom, large ? styles.large : ''].join(' ')} style={{ left, top }} aria-hidden="true">
      <div className={styles.faces}>
        {ability
          ? <AbilityCard ability={card} half={sourceHalf} sleeve={shown.sleeve} style={{ width }} />
          : (
            <div className={styles.scan} style={{ width: boxWidth, height: boxHeight }} data-read-turn={turn || undefined}>
              <div
                className={styles.turned}
                style={turn ? { width, height, left: (boxWidth - width) / 2, top: (boxHeight - height) / 2, transform: `rotate(${turn}deg)` } : undefined}
              >
                {modal
                  ? <ModesCard spell={card} sleeve={shown.sleeve} style={{ width }} />
                  : useHeroShader && resolvedStyle
                    ? <InteractiveCardStage cardStyle={resolvedStyle} name={shown.card.displayName ?? shown.card.name ?? ''} mode="auto" style={{ width }} />
                    : <CardFace card={card} size="large" priority="high" sleeve={shown.sleeve} style={{ width }} hidden={unseen} />}
              </div>
              {stickers.length > 0 && (
                <div className={styles.stickers}>
                  {stickers.map((sticker) => (
                    <span key={sticker.kind} className={[styles.sticker, styles[sticker.kind], sticker.trend ? styles[sticker.trend] : ''].join(' ')}>
                      {sticker.text}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        {modal && (
          <figure className={styles.printing} style={{ width: width * 0.62 }}>
            <CardFace card={card} size="normal" priority="high" printed />
            <figcaption>{t('match.zoom.printed')}</figcaption>
          </figure>
        )}
        {source && (
          <figure className={styles.printing} style={{ width: width * 0.62 }}>
            {sourceTurn ? (
              // a sideways source (a battle, a Room) turned to read, in a landscape box
              <div className={styles.turnedPrinting} style={{ height: width * 0.62 * (63 / 88) }}>
                <div style={{ width: width * 0.62 * (63 / 88), transform: `translate(-50%, -50%) rotate(${sourceTurn}deg)` }}>
                  <CardFace card={source} size="normal" priority="high" printed />
                </div>
              </div>
            ) : <CardFace card={source} size="normal" priority="high" printed />}
            <figcaption>{t('match.zoom.source')}</figcaption>
          </figure>
        )}
        {itself && (
          <figure className={styles.printing} style={{ width: width * 0.62 }}>
            <CardFace card={itself} size="normal" priority="high" printed />
            <figcaption>{t('match.zoom.copyOf')}</figcaption>
          </figure>
        )}
        {back && card.transformable && (
          <CardFace card={back} face={showsBackFace(card) ? 'front' : 'back'} size="normal" priority="high" sleeve={shown.sleeve} style={{ width: width * 0.62 }} />
        )}
      </div>
      {(rulesShown || facts.length > 0 || hints.length > 0 || terms.length > 0) && (
        <aside ref={columnRef} className={styles.column} style={{ left: panelLeft - left, width: panelWidth }}>
          {rulesShown && (
            <section className={styles.rules} data-zoom-rules="">
              {!halves && (
                <div className={styles.head}>
                  <h3 className={styles.title}>
                    <span>{card.displayName ?? card.name}</span>
                    {cost && <span className={styles.cost}><PromptText text={cost} /></span>}
                  </h3>
                  <p className={styles.types}>
                    <Words words={types.left} />
                    {types.right.length > 0 && <> — <Words words={types.right} /></>}
                  </p>
                </div>
              )}
              {halves
                ? (
                  <>
                    {halves.shared.length > 0 && (
                      <ul className={styles.lines}>
                        {halves.shared.map((line, index) => <li key={index}><RulesLine line={line} card={card} /></li>)}
                      </ul>
                    )}
                    {halves.halves.map((half) => (
                      <section key={half.name} className={[styles.half, half.locked ? styles.locked : ''].join(' ')} data-half={half.name} data-locked={half.locked ? '' : undefined}>
                        <h3 className={styles.title}>
                          <span>{half.name}</span>
                          {half.cost && <span className={styles.cost}><PromptText text={half.cost} /></span>}
                        </h3>
                        <p className={styles.types}>
                          {half.typeLine}
                          {half.locked && <span className={styles.lockLabel}><Lock size={13} aria-hidden="true" /> {t('match.zoom.locked')}</span>}
                        </p>
                        <ul className={styles.lines}>
                          {half.rules.map((line, index) => <li key={index}><RulesLine line={line} card={card} /></li>)}
                        </ul>
                      </section>
                    ))}
                  </>
                )
                : (changes ? changes.lines.length : cardRules.length) > 0 && (
                  <ul className={styles.lines}>
                    {changes
                      ? changes.lines.map((line, index) => (
                        <li key={index} className={styles[line.change]} data-change={line.change === 'same' ? undefined : line.change}>
                          <RulesLine line={line.text} card={card} />
                        </li>
                      ))
                      : cardRules.map((line, index) => <li key={index}><RulesLine line={line} card={card} /></li>)}
                  </ul>
                )}
            </section>
          )}
          {(facts.length > 0 || hints.length > 0) && (
            <ul className={styles.details}>
              {facts.map((line) => <li key={line}>{line}</li>)}
              {hints.map((hint) => (
                <li key={hint.text} className={[styles.hint, styles[hint.tone]].join(' ')} data-tone={hint.tone}>
                  {hint.tone === 'good' && <Check size={17} aria-hidden="true" />}
                  {hint.tone === 'bad' && <X size={17} aria-hidden="true" />}
                  {hint.text}
                </li>
              ))}
            </ul>
          )}
          {terms.length > 0 && (
            <section className={styles.mechanics}>
              <h3 className={styles.mechanicsTitle}>{t('match.zoom.mechanics')}</h3>
              <dl className={styles.terms}>
                {terms.map((term) => (
                  <div key={term.name} className={styles.term}>
                    <dt>{term.name}</dt>
                    <dd><PromptText text={term.text} /></dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </aside>
      )}
    </div>
  );
}

function Words({ words }: { words: ChangedLine[] }) {
  return words.map((word, index) => (
    <span key={`${word.text}-${index}`} className={styles[word.change]}>{index > 0 ? ' ' : ''}{word.text}</span>
  ));
}

interface Sticker {
  kind: 'pt' | 'loyalty' | 'defense';
  text: string;
  trend: 'up' | 'down' | null;
}

function trendOf(now: string | undefined, printed: string | undefined): 'up' | 'down' | null {
  const a = Number(now);
  const b = Number(printed);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  return a > b ? 'up' : 'down';
}

/**
 * Numbers on the permanent that differ from what its scan prints: its power and toughness (also when the printing has
 * none, an animated land), its loyalty and its defense.
 */
function stickersOf(card: PermanentView, base: CardView | null): Sticker[] {
  const stickers: Sticker[] = [];
  if (base && printsPowerToughness(card)) {
    const printed = printsPowerToughness(base);
    if (!printed || base.power !== card.power || base.toughness !== card.toughness) {
      const power = printed ? trendOf(card.power, base.power) : null;
      const toughness = printed ? trendOf(card.toughness, base.toughness) : null;
      stickers.push({ kind: 'pt', text: `${card.power}/${card.toughness}`, trend: power === 'down' || toughness === 'down' ? 'down' : power ?? toughness });
    }
  }
  if (card.loyalty && card.startingLoyalty && card.loyalty !== card.startingLoyalty) {
    stickers.push({ kind: 'loyalty', text: card.loyalty, trend: trendOf(card.loyalty, card.startingLoyalty) });
  }
  if (card.defense && card.startingDefense && card.defense !== card.startingDefense) {
    stickers.push({ kind: 'defense', text: card.defense, trend: trendOf(card.defense, card.startingDefense) });
  }
  return stickers;
}

function onBattlefield(view: GameView | null | undefined, id: string): boolean {
  return (view?.players ?? []).some((player) => !!player.battlefield && id in player.battlefield);
}

/** What the picture can't show: counters, damage, combat target, stack modes/targets, who controls it. */
function details(card: PermanentView & CardView, view?: GameView | null, attackTargets?: ReadonlyMap<string, string>): string[] {
  const lines: string[] = [];
  if (card.id) {
    const attacking = attackTargets?.get(card.id);
    if (attacking) lines.push(`Attacking ${attacking}`);
  }
  if ((card.damage ?? 0) > 0) lines.push(`${card.damage} damage marked`);
  for (const counter of card.counters ?? []) {
    if ((counter.count ?? 0) > 0) lines.push(`${counter.count} × ${counter.name}`);
  }
  if (card.nameController && card.nameOwner && card.nameOwner !== card.nameController) {
    lines.push(`Controlled by ${card.nameController}, owned by ${card.nameOwner}`);
  }
  if (view?.stack && card.id && card.id in view.stack) {
    const summary = describeStackTargets(card, view);
    for (const line of summary.lines) {
      const prefix = line.index !== null && summary.targetCount > 1 ? `[${line.index}] ` : '';
      if (line.effect && line.targetName) lines.push(`${prefix}${line.effect} → ${line.targetName}`);
      else if (line.effect) lines.push(`Chosen: ${line.effect}`);
      else if (line.targetName) lines.push(`${prefix}Target: ${line.targetName}`);
    }
  }

  return lines;
}
