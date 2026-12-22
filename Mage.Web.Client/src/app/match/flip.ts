import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useStage } from './stageContext';

/**
 * Cards fly between zones: every card element records where it was (in stage coordinates, keyed by the
 * physical card id). When a card appears somewhere new, it starts from its last known place and travels
 * to its new one (FLIP). Zones register fallback origins (a player's library, an opponent's hidden hand).
 */

interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  at: number;
}

const placements = new Map<string, Placement>();
const origins = new Map<string, Placement>();
/** flights under way, by card: a combat hit can hold one at its start (holdFlight) */
const flights = new Map<string, Animation>();
/** copies of battlefield cards as they looked when they left, kept briefly for standIn */
const afterimages = new Map<string, { node: HTMLElement; placement: Placement }>();
const AFTERIMAGE_MS = 1500;
let motionEnabled = true;

/**
 * How long until a card's flight puts it down, in ms (0 when it isn't flying): the flight's ease-out sets the card
 * down at about half its length, the rest is settling. A landing ring and its thud keep to this.
 */
export function landingIn(cardId: string): number {
  const flight = flights.get(cardId);
  const duration = Number(flight?.effect?.getTiming().duration ?? 0);
  if (!flight || !duration) return 0;
  return Math.max(0, duration * 0.5 - Number(flight.currentTime ?? 0));
}

export function setCardMotion(enabled: boolean) {
  motionEnabled = enabled;
}

/** Whether card motion and effects should play (the setting and the system's reduced-motion preference). */
export function motionAllowed(): boolean {
  return motionEnabled && !reducedMotion();
}

/** Where a card was last seen on the stage (its box, in stage pixels), e.g. a creature that just died. */
export function lastPlacement(cardId: string): { x: number; y: number; width: number; height: number } | null {
  const placement = placements.get(cardId);
  return placement ? { x: placement.x, y: placement.y, width: placement.width, height: placement.height } : null;
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Where an element sits on the stage: its centre from the screen box (a turn about the centre doesn't move it),
 * its size from layout, which ignores rotation, so a tapped card doesn't read as a differently sized one.
 */
function measure(element: HTMLElement, stageElement: HTMLElement | null, scale: number, rotation: number): Placement | null {
  if (!stageElement) return null;
  const box = element.getBoundingClientRect();
  const stageBox = stageElement.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return null;
  const width = element.offsetWidth || box.width / scale;
  const height = element.offsetHeight || box.height / scale;
  const centerX = (box.left + box.width / 2 - stageBox.left) / scale;
  const centerY = (box.top + box.height / 2 - stageBox.top) / scale;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height, rotation, at: performance.now() };
}

/** A zone that cards come from or vanish into (library, hidden hand, graveyard pile). */
export function useFlipOrigin(key: string, ref: RefObject<HTMLElement | null>) {
  const stage = useStage();
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const placement = measure(element, stage.element, stage.scale, 0);
    if (placement) origins.set(key, { ...placement, at: Number.POSITIVE_INFINITY });
  });
}

/**
 * Keep a card that just left where it was until `release` is called: a creature killed in combat stays in its place
 * until its swing and the hit that killed it have landed (#413), then flies on. Returns the flying element (it can
 * swing and recoil, with additive animations, on top of the held flight), or null when the card isn't flying.
 */
export function holdFlight(cardId: string): { element: Element; release: (ms: number) => void } | null {
  const flight = flights.get(cardId);
  const element = (flight?.effect as KeyframeEffect | null)?.target ?? null;
  if (!flight || !element || flight.playState === 'finished') return null;
  flight.pause();
  flight.currentTime = 0;
  let released = false;
  const release = (ms: number) => {
    if (released) return;
    released = true;
    setTimeout(() => {
      if (flight.playState === 'paused') flight.play();
    }, Math.max(0, ms));
  };
  // never held for good, whatever happens to the effect that held it
  setTimeout(() => release(0), 4000);
  return { element, release };
}

/**
 * Put a battlefield card that just left back where it stood, as it looked there: a creature killed in combat stays to
 * swing and take its hit (#413) in its battlefield face, which its card in the graveyard doesn't have. Returns the
 * copy and a function that takes it away, or null when the card left too long ago or wasn't on the battlefield.
 * `stood`: the centre of the card on the last view. Measured as it leaves, a card can already have shifted: the cards
 * leaving its row before it close up the row.
 */
export function standIn(cardId: string, stageElement: HTMLElement | null, stood?: { x: number; y: number } | null): { element: HTMLElement; remove: (ms: number) => void } | null {
  const image = afterimages.get(cardId);
  afterimages.delete(cardId);
  if (!image || !stageElement || performance.now() - image.placement.at > AFTERIMAGE_MS) return null;
  const { node } = image;
  const placement = stood
    ? { ...image.placement, x: stood.x - image.placement.width / 2, y: stood.y - image.placement.height / 2 }
    : image.placement;
  for (const marked of [node, ...node.querySelectorAll('[data-object-id]')]) marked.removeAttribute('data-object-id');
  node.setAttribute('aria-hidden', 'true');
  node.inert = true;
  node.dataset.standIn = '';
  Object.assign(node.style, {
    position: 'absolute', left: `${placement.x}px`, top: `${placement.y}px`, width: `${placement.width}px`,
    height: `${placement.height}px`, margin: '0', pointerEvents: 'none', zIndex: '45',
  });
  stageElement.appendChild(node);
  let removed = false;
  const remove = (ms: number) => {
    if (removed) return;
    removed = true;
    setTimeout(() => node.remove(), Math.max(0, ms));
  };
  // never left standing for good, whatever happens to the effect that placed it
  setTimeout(() => remove(0), 4000);
  return { element: node, remove };
}

/**
 * Animate a card element from wherever that card was last seen.
 * `fallbackOrigin` names a zone to fly from when the card was never on screen (a draw, an opponent's cast).
 * `shift` is how far the card's zone has scrolled it (a big hand): when it changes, the card's new place is noted
 * without a flight, since the card itself didn't go anywhere.
 * `posed` is a pose of the card's own (a hand card lifted under the pointer): while it holds, the card isn't measured,
 * so its place stays the resting one and the lift (a CSS transition) is never taken for a move and flown (#248).
 */
export function useFlip(cardId: string | undefined, ref: RefObject<HTMLElement | null>, options: { rotation?: number; fallbackOrigin?: string; shift?: number; posed?: boolean; afterimage?: boolean } = {}) {
  const stage = useStage();
  const rotation = options.rotation ?? 0;
  const afterimage = options.afterimage ?? false;
  const shift = options.shift ?? 0;
  const posed = options.posed ?? false;
  // the element's first layout: it may have come from another zone at another angle (the fanned hand)
  const arrived = useRef(false);
  const shifted = useRef(shift);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !cardId || !stage.element) return;
    const firstLayout = !arrived.current;
    arrived.current = true;
    // a posed card keeps its resting place (one never seen yet notes where it is, so it doesn't fly from its origin later)
    if (posed) {
      if (!placements.has(cardId)) {
        const here = measure(element, stage.element, stage.scale, rotation);
        if (here) placements.set(cardId, here);
      }
      return;
    }
    // a card in flight is measured where it lands, not mid-air (a pose easing back counts: it settles where it rests)
    if (element.getAnimations().some((animation) => animation.playState === 'running')) return;
    const now = measure(element, stage.element, stage.scale, rotation);
    if (!now) return;
    const before = placements.get(cardId);
    // a card seen before flies from where it was, however long ago; only a card never on screen (a draw, an
    // opponent's spell) comes from its zone's origin. A card that hasn't moved has the same box: no flight.
    const from = before ?? (options.fallbackOrigin ? origins.get(options.fallbackOrigin) ?? null : null);
    placements.set(cardId, now);
    if (shifted.current !== shift) {
      shifted.current = shift;
      return;
    }

    if (!from || !motionEnabled || reducedMotion()) return;
    const dx = from.x + from.width / 2 - (now.x + now.width / 2);
    const dy = from.y + from.height / 2 - (now.y + now.height / 2);
    const scale = from.width / Math.max(1, now.width);
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(scale - 1) < 0.02) return;

    // individual transform properties compose with the card's own transform (tapped, attacking), so the flight
    // never undoes a card's turn. An angle change on the same element is the card's own tap transition.
    const turn = firstLayout ? from.rotation - rotation : 0;
    const flight = element.animate(
      [
        { translate: `${dx}px ${dy}px`, scale: String(scale), rotate: `${turn}deg`, zIndex: 50 },
        { translate: '0px 0px', scale: '1', rotate: '0deg', zIndex: 50 },
      ],
      { id: 'flight', duration: Math.min(560, 260 + Math.hypot(dx, dy) * 0.25), easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    );
    flights.set(cardId, flight);
    const done = () => {
      if (flights.get(cardId) === flight) flights.delete(cardId);
    };
    flight.oncancel = done;
    flight.onfinish = () => {
      done();
      const landed = measure(element, stage.element, stage.scale, rotation);
      if (landed) placements.set(cardId, landed);
    };
  });

  // remember the final place when the card leaves this zone
  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      if (!element || !cardId || !stage.element) return;
      const last = measure(element, stage.element, stage.scale, rotation);
      if (!last) return;
      placements.set(cardId, last);
      if (afterimage) afterimages.set(cardId, { node: element.cloneNode(true) as HTMLElement, placement: last });
    };
  }, [cardId, ref, stage, rotation, afterimage]);
}
