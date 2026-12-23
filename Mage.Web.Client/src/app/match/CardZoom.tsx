import { Check, Lock, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { announcedX, isStackAbility, printsPowerToughness } from '../../core/game/cards';
import { NO_LAST_KNOWN, type LastKnown } from '../../core/game/lastKnown';
import { explainCard, splitRules } from '../../core/game/glossary';
import { describeStackTargets } from '../../core/game/stackTargets';
import { cardChanges, changedFrom, type ChangedLine } from '../../core/game/cardChanges';
import { halvesOf } from '../../core/game/cardHalves';
import { readableTurn } from '../../core/game/cardShape';
import { formatRule } from '../../core/game/rulesText';
import { AbilityCard } from '../ui/AbilityCard';
import { abilityKind } from '../ui/abilityKind';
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
export function CardZoom({ large = false, big = false, view, attackTargets, lastKnown = NO_LAST_KNOWN }: {
  large?: boolean;
  big?: boolean;
  view?: GameView | null;
  attackTargets?: ReadonlyMap<string, string>;
  /** permanents that abilities on the stack come from, as last seen before they left the battlefield */
  lastKnown?: LastKnown;
}) {
  const zoom = useMatchUi((state) => state.zoom);
  const dragging = useMatchUi((state) => Boolean(state.dragging || state.blockDrag));
  const detailOpen = useMatchUi((state) => !!state.detail);
  const peekHeld = useMatchUi((state) => state.peekHeld);
  const hoverZoom = useSettings((state) => state.settings.hoverZoom);
  const t = useT();
  const stage = useStage();
  const [settled, setSettled] = useState<typeof zoom>(null);
  const settledCard = zoom && !dragging && settled === zoom ? zoom.card : null;
  // an ability on the stack zooms as its source: the permanent as it is now, else the card as printed
  const hovered = settledCard ? subjectOf(settledCard, view) : null;
  // what the keywords and mechanics in the rules beside it mean: the ability's, when the card stands for one
  const explained = settledCard && hovered !== settledCard ? settledCard : hovered;
  const terms = useMemo(() => (explained ? explainCard(explained).terms : []), [explained]);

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
    const subject = subjectOf(zoom.card, null);
    if (!isStackAbility(subject)) {
      warmCards([subject], ['large'], 'high');
      const backFace = (subject as PermanentView).secondCardFace;
      if (backFace && (subject as PermanentView).transformable) warmCards([backFace], ['normal'], 'high');
    }
    const timer = setTimeout(() => setSettled(zoom), DELAY_MS);
    return () => clearTimeout(timer);
  }, [zoom, dragging]);

  // show the hovered card only once the pointer has rested on it
  const shown = zoom && !dragging && settled === zoom ? zoom : null;
  const fxMode = useCardStyleFxMode();
  const subject = shown ? hovered : null;
  const resolvedStyle = useResolvedCardStyle(subject && !isStackAbility(subject) ? subject as PermanentView : undefined);
  const shownPermanent = subject && !isStackAbility(subject) && subject.id && onBattlefield(view, subject.id)
    ? subject as PermanentView
    : null;
  const lookedUp = useLookedUpPrinting(shownPermanent);
  const useHeroShader = Boolean(
    resolvedStyle
    && fxMode !== 'still'
    && !showsBackFace(subject ?? {})
    && (resolvedStyle.framed || resolvedStyle.finish !== 'matte' || resolvedStyle.layers.fg),
  );
  // a card that left its place while hovered (cast from hand, died) never reports the pointer leaving it
  // ...or that changed zone under the same id (a spell becoming a permanent): only the hovered element counts
  const element = shown?.anchor
    ?? (shown?.card.id ? stage.element?.querySelector(`[data-object-id="${CSS.escape(shown.card.id)}"]`) : null);
  // a finger doesn't hover: on touch the card opens with a long press instead (the detail view)
  const touch = lastPointerType() === 'touch';
  if (!shown || !subject || touch || detailOpen || !element || !element.isConnected || !element.matches(':hover')) return null;
  if (shown.peek && !hoverZoom && !peekHeld) return null;
  const card = subject as PermanentView;
  // an ability without a source to show (an emblem's, a delayed trigger's)
  const ability = isStackAbility(subject);
  // an ability on the stack shown as its source, as on paper: the card is the picture, the column is the ability
  const using = subject !== shown.card && isStackAbility(shown.card) ? shown.card : null;
  const permanent = !ability && !card.faceDown && !!card.id && onBattlefield(view, card.id);
  // a face-down permanent the player may not look at comes without a name
  const unseen = Boolean(card.faceDown && !card.name);
  // a split card, Room or Adventure card: its rules half by half
  const halves = ability || unseen || using ? null : halvesOf(card, permanent ? card.original ?? lookedUp : null);
  // a permanent changed from its printing: the scan stays as printed, the column marks what changed (a Room isn't
  // compared: its printing holds both doors)
  const base = permanent && !halves ? changedFrom(card, lookedUp) : null;
  const changes = base && !using ? cardChanges(card, base) : null;
  // a Clone is drawn as what it copies; the card it really is goes beside it (a token copy has no card of its own)
  const itself = permanent && card.copy && card.original && card.original.name !== card.name ? card.original : null;
  const back = card.secondCardFace;
  const { state } = splitRules(card);
  const { rules: allRules, hints } = splitRules(using ?? card);
  // a spell's chosen modes are listed with their targets among the facts
  const cardRules = allRules.filter((line) => !formatRule(line).chosen);
  const stickers = permanent ? stickersOf(card, base) : [];
  // a card that left the battlefield this turn (an ability's source, a creature that died): what it had there
  const departed = card.id && !onBattlefield(view, card.id) ? lastKnown[card.id] : undefined;
  const x = announcedX(using ?? card);
  const departedFacts = departed ? remembered(departed, x === null) : [];
  const facts = [
    ...(card.flipped && card.alternateName ? [t('match.zoom.flippedFrom', { name: card.alternateName })] : []),
    ...(x !== null ? [t('match.zoom.x', { x })] : []),
    ...state,
    ...details(card, view, attackTargets),
    ...(departedFacts.length > 0 ? [t('match.zoom.lastKnown', { facts: departedFacts.join(', ') })] : []),
    // the stack item's own choices: its modes and targets
    ...(subject !== shown.card ? stackDetails(shown.card, view) : []),
  ];
  const width = large ? LARGE_WIDTH : big ? BIG_WIDTH : ZOOM_WIDTH;
  const height = width * (88 / 63);
  // the scan turned so its text reads the right way up: a sideways card takes a landscape box
  const turn = ability ? 0 : readableTurn(card);
  const sideways = turn === 90 || turn === -90;
  const boxWidth = sideways ? height : width;
  const boxHeight = sideways ? width : height;
  const point = toStagePoint(stage, shown.x, shown.y);
  const pointerRight = point.x > stage.width / 2;
  // a second face sits beside the first: the zoom is that much wider
  const span = (back && card.transformable) || itself ? boxWidth + width * 0.62 + 12 : boxWidth;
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
  const cost = using ? '' : (card.manaCostLeftStr ?? []).join('');

  return (
    <div ref={zoomRef} className={[styles.zoom, large ? styles.large : ''].join(' ')} style={{ left, top }} aria-hidden="true">
      <div className={styles.faces}>
        {ability
          ? <AbilityCard ability={card} sleeve={shown.sleeve} style={{ width }} />
          : (
            <div className={styles.scan} style={{ width: boxWidth, height: boxHeight }} data-read-turn={turn || undefined}>
              <div
                className={styles.turned}
                style={turn ? { width, height, left: (boxWidth - width) / 2, top: (boxHeight - height) / 2, transform: `rotate(${turn}deg)` } : undefined}
              >
                {useHeroShader && resolvedStyle
                  ? <InteractiveCardStage cardStyle={resolvedStyle} name={card.displayName ?? card.name ?? ''} mode="auto" style={{ width }} />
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
            <section className={styles.rules} data-zoom-rules="" data-ability={using ? '' : undefined}>
              {!halves && (
                <div className={styles.head}>
                  <h3 className={styles.title}>
                    <span>{card.displayName ?? card.name}</span>
                    {cost && <span className={styles.cost}><PromptText text={cost} /></span>}
                  </h3>
                  <p className={[styles.types, using ? styles.abilityKind : ''].join(' ')}>
                    {using
                      ? t(abilityKind(using))
                      : (
                        <>
                          <Words words={types.left} />
                          {types.right.length > 0 && <> — <Words words={types.right} /></>}
                        </>
                      )}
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
  return [...lines, ...stackDetails(card, view)];
}

/**
 * A permanent's numbers as the server last showed them on the battlefield: power and toughness, damage, counters (and
 * its X, `withX`). Its other features (abilities, types) stay out: next to a card in another zone they would read as
 * the card's now.
 */
function remembered(permanent: PermanentView, withX: boolean): string[] {
  const x = withX ? announcedX(permanent) : null;
  return [
    ...(printsPowerToughness(permanent) ? [`${permanent.power}/${permanent.toughness}`] : []),
    ...((permanent.damage ?? 0) > 0 ? [`${permanent.damage} damage`] : []),
    ...(permanent.counters ?? []).filter((counter) => (counter.count ?? 0) > 0).map((counter) => `${counter.count} × ${counter.name}`),
    ...(x !== null ? [`X = ${x}`] : []),
  ];
}

/** A stack item's chosen modes and targets. */
function stackDetails(card: CardView, view?: GameView | null): string[] {
  if (!view?.stack || !card.id || !(card.id in view.stack)) return [];
  const summary = describeStackTargets(card, view);
  return summary.lines.flatMap((line) => {
    const prefix = line.index !== null && summary.targetCount > 1 ? `[${line.index}] ` : '';
    if (line.effect && line.targetName) return [`${prefix}${line.effect} → ${line.targetName}`];
    if (line.effect) return [`Chosen: ${line.effect}`];
    if (line.targetName) return [`${prefix}Target: ${line.targetName}`];
    return [];
  });
}

/**
 * What the zoom shows for a hovered card: an ability on the stack shows its source, the permanent as it is now if it's
 * still on the battlefield, else the card as printed. An ability with no source card stays itself.
 */
function subjectOf(card: CardView, view: GameView | null | undefined): CardView {
  if (!isStackAbility(card)) return card;
  const source = card.sourceCard;
  if (source?.id) {
    for (const player of view?.players ?? []) {
      const permanent = player.battlefield?.[source.id];
      if (permanent) return permanent;
    }
  }
  return source?.name ? asCard(source) : card;
}

const asCards = new WeakMap<CardView, CardView>();

/**
 * The server types an ability's source card with the ability's own object type (ABILITY_STACK_FROM_CARD): typed as a
 * card, the zoom draws its printing. The same object for the same source, so a settled zoom stays settled.
 */
function asCard(source: CardView): CardView {
  if (!isStackAbility(source)) return source;
  let card = asCards.get(source);
  if (!card) {
    card = { ...source, mageObjectType: undefined };
    asCards.set(source, card);
  }
  return card;
}
