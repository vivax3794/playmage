import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { isStackAbility } from '../../core/game/cards';
import { explainCard, splitRules } from '../../core/game/glossary';
import { describeStackTargets } from '../../core/game/stackTargets';
import { changedFrom } from '../../core/game/cardChanges';
import { AbilityCard, ChosenModesText } from '../ui/AbilityCard';
import { LiveCard } from '../ui/LiveCard';
import { useLookedUpPrinting } from '../decks/cardInfo';
import { showsBackFace } from '../../core/images/imageLinks';
import { CardFace } from '../ui/CardFace';
import { warmCards } from '../ui/imageCache';
import { useT } from '../i18n';
import { useResolvedCardStyle } from '../ui/cardStyles';
import { InteractiveCardStage } from '../ui/cardTreatments/InteractiveCardStage';
import { useCardStyleFxMode } from '../ui/cardTreatments/TableLightContext';
import { PromptText } from '../ui/PromptText';
import { RulesText } from '../ui/RulesText';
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

  // the card is placed inside the stage; its rules and notes underneath can still run past the bottom: lift it all
  const zoomRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = zoomRef.current;
    if (!element) return;
    const overflow = element.offsetTop + element.offsetHeight - (stage.height - EDGE);
    if (overflow > 0) element.style.top = `${Math.max(EDGE, element.offsetTop - overflow)}px`;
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
  // a frameless full-art style puts rules text under the zoomed card; framed styles already print rules on the card
  const fxMode = useCardStyleFxMode();
  const resolvedStyle = useResolvedCardStyle(shown && !isStackAbility(shown.card) ? shown.card as PermanentView : undefined);
  const styled = Boolean(resolvedStyle && !resolvedStyle.framed);
  const shownPermanent = shown && !isStackAbility(shown.card) && shown.card.id && onBattlefield(view, shown.card.id)
    ? shown.card as PermanentView
    : null;
  const lookedUp = useLookedUpPrinting(shownPermanent);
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
  // a permanent changed from its printing is drawn as it is now, its printing beside it; a Clone shows what it really is
  const permanent = !isStackAbility(shown.card) && !useHeroShader && !card.faceDown && !!card.id && onBattlefield(view, card.id);
  const base = permanent ? changedFrom(card, lookedUp) : null;
  const live = base !== null;
  // a token copy's own printing is the card it copies: only a Clone has something else to show
  const itself = permanent && card.copy && card.original && card.original.name !== card.name ? card.original : null;
  const printing = live ? base : itself;
  const back = printing ? undefined : card.secondCardFace;
  // a face-down permanent the player may not look at comes without a name
  const unseen = Boolean(card.faceDown && !card.name);
  const { rules: cardRules, state } = splitRules(card);
  // the server's lines about its situation always show: the board draws only some of them
  const extra = [...state, ...details(card, view, attackTargets, !live)];
  const rules = styled ? cardRules : [];
  const width = large ? LARGE_WIDTH : big ? BIG_WIDTH : ZOOM_WIDTH;
  const height = width * (88 / 63);
  const point = toStagePoint(stage, shown.x, shown.y);
  const pointerRight = point.x > stage.width / 2;
  // the second face sits beside the first: the panel is that much wider
  const span = (back && card.transformable) || printing ? width * 1.62 + 12 : width;
  const left = large
    ? (pointerRight ? EDGE : stage.width - span - EDGE)
    : pointerRight ? point.x - width - 60 : point.x + 60;
  const top = large
    ? Math.max(EDGE, (stage.height - height) / 2 - 40)
    : Math.max(EDGE, Math.min(stage.height - height - EDGE, point.y - height / 2));

  // the panel goes on the side of the card away from the pointer (toward the middle of the table when large)
  const panelWidth = large ? LARGE_PANEL_WIDTH : PANEL_WIDTH;
  const panelRight = large ? pointerRight : !pointerRight;
  const panelLeft = panelRight
    ? Math.min(left + span + PANEL_GAP, stage.width - panelWidth - 8)
    : Math.max(8, left - panelWidth - PANEL_GAP);

  return (
    <div ref={zoomRef} className={[styles.zoom, large ? styles.large : ''].join(' ')} style={{ left, top }} aria-hidden="true">
      <div className={styles.faces}>
        {isStackAbility(card)
          ? <AbilityCard ability={card} sleeve={shown.sleeve} style={{ width }} />
          : useHeroShader && resolvedStyle
            ? <InteractiveCardStage cardStyle={resolvedStyle} name={shown.card.displayName ?? shown.card.name ?? ''} mode="auto" style={{ width }} />
            : live
              ? <LiveCard card={card} base={base} style={{ width }} />
              : <CardFace card={card} size="large" priority="high" sleeve={shown.sleeve} style={{ width }} hidden={unseen} overlay={<ChosenModesText spell={card} />} />}
        {printing && (
          <figure className={styles.printing} style={{ width: width * 0.62 }}>
            <CardFace card={printing} size="normal" priority="high" printed />
            <figcaption>{card.copy ? t('match.zoom.copyOf') : t('match.zoom.printed')}</figcaption>
          </figure>
        )}
        {back && card.transformable && (
          <CardFace card={back} face={showsBackFace(card) ? 'front' : 'back'} size="normal" priority="high" sleeve={shown.sleeve} style={{ width: width * 0.62 }} />
        )}
      </div>
      {rules.length > 0 && <RulesText lines={rules} card={card} className={styles.rules} />}
      {extra.length > 0 && (
        <ul className={styles.details}>
          {extra.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {terms.length > 0 && (
        <aside className={styles.mechanics} style={{ left: panelLeft - left, width: panelWidth, maxHeight: stage.height - top - EDGE }}>
          <h3 className={styles.mechanicsTitle}>{t('match.zoom.mechanics')}</h3>
          <dl className={styles.terms}>
            {terms.map((term) => (
              <div key={term.name} className={styles.term}>
                <dt>{term.name}</dt>
                <dd><PromptText text={term.text} /></dd>
              </div>
            ))}
          </dl>
        </aside>
      )}
    </div>
  );
}

function onBattlefield(view: GameView | null | undefined, id: string): boolean {
  return (view?.players ?? []).some((player) => !!player.battlefield && id in player.battlefield);
}

/** What the picture can't show: changed stats, counters, damage, combat target, stack modes/targets, who controls it. */
/** `stats`: also its changed power and toughness, when the picture is its printing. */
function details(card: PermanentView & CardView, view?: GameView | null, attackTargets?: ReadonlyMap<string, string>, stats = true): string[] {
  const lines: string[] = [];
  if (card.id) {
    const attacking = attackTargets?.get(card.id);
    if (attacking) lines.push(`Attacking ${attacking}`);
  }
  if (stats && card.power !== undefined && card.toughness !== undefined && (card.cardTypes ?? []).includes('CREATURE')) {
    const base = card.original;
    if (base && (base.power !== card.power || base.toughness !== card.toughness)) {
      lines.push(`Now ${card.power}/${card.toughness} (printed ${base.power}/${base.toughness})`);
    }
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
