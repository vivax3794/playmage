import { QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardView, GameView } from '../../protocol/generated/views';
import { isStackAbility } from '../../core/game/cards';
import { splitRules } from '../../core/game/glossary';
import type { ScenarioCaptures } from '../../core/headless/scenarioRunner';
import { loadTestCatalog } from '../../test/catalog';
import { useMatchUi } from '../match/matchUi';
import { queryClient } from '../queries';
import { useSettings } from '../stores/settings';
import { CaptureScene } from './CaptureScene';

/** Every board a real server sent (saved by the board scenarios) draws, and every card and ability on it zooms. */

const FILES = import.meta.glob<ScenarioCaptures>('./captures/*.json', { import: 'default', eager: true });

beforeEach(() => {
  vi.useFakeTimers();
  loadTestCatalog();
  useSettings.getState().update({ sound: false, hoverZoom: true });
  // the zoom shows only for the card under the pointer
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':hover' ? true : matches.call(this, selector);
  });
});

afterEach(() => {
  useMatchUi.getState().setZoom(null);
  queryClient.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function objects(view: GameView): CardView[] {
  return [
    ...(view.players ?? []).flatMap((player) => Object.values(player.battlefield ?? {})),
    ...Object.values(view.stack ?? {}),
    ...Object.values(view.myHand ?? {}),
    ...(view.players ?? []).flatMap((player) => Object.values(player.graveyard ?? {})),
  ];
}

describe('captured boards', () => {
  test('there are captures to check', () => {
    expect(Object.keys(FILES).length).toBeGreaterThan(0);
  });

  test("an opponent's face-down permanent zooms as a card back", async () => {
    const { container, unmount } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dev/capture?id=planeswalker&step=0']}><CaptureScene /></MemoryRouter>
      </QueryClientProvider>,
    );
    await act(async () => {
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(500);
    });
    const anchor = container.querySelector('[data-object-id]')!;
    const card = { id: anchor.getAttribute('data-object-id')!, name: '', faceDown: true, cardTypes: ['CREATURE'], power: '2', toughness: '2' } as CardView;
    act(() => useMatchUi.getState().setZoom({ card, x: 400, y: 300, anchor }));
    act(() => vi.advanceTimersByTime(400));
    expect(container.querySelector('[class*="zoom"][aria-hidden="true"] [data-back]')).toBeTruthy();
    unmount();
  });

  async function zoomed(id: string, step: number, name: string) {
    const view = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/dev/capture?id=${id}&step=${step}`]}><CaptureScene /></MemoryRouter>
      </QueryClientProvider>,
    );
    await act(async () => {
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(500);
    });
    const card = objects(FILES[`./captures/${id}.json`].captures[step].view).find((each) => each.name === name)!;
    // a graveyard card has no element of its own: it zooms from its pile, as the top card
    const anchor = view.container.querySelector(`[data-object-id="${CSS.escape(card.id!)}"]`)
      ?? view.container.querySelector('button[aria-label*="graveyard" i]')!;
    act(() => useMatchUi.getState().setZoom({ card, x: 400, y: 300, anchor }));
    act(() => vi.advanceTimersByTime(400));
    return { ...view, zoom: view.container.querySelector('[class*="zoom"][aria-hidden="true"]')! };
  }

  test('a half on the stack is cut from the scan and turned to read; an Adventure gets its own face', async () => {
    const onStack = async (id: string, step: number, name: string) => {
      const view = await zoomed(id, step, name);
      const item = view.container.querySelector(`li[aria-label^="${name},"]`)!;
      const shown = { turn: item.querySelector('[data-half-turn]')?.getAttribute('data-half-turn') ?? null, text: item.textContent ?? '' };
      view.unmount();
      return shown;
    };
    expect((await onStack('room', 1, 'Bottomless Pool')).turn).toBe('90');
    expect((await onStack('battle', 0, 'Invasion of Zendikar')).turn).toBeNull();
    expect((await onStack('aftermath', 3, 'Ribbons')).turn).toBe('-90');
    // an aftermath card's first half reads upright: the whole card
    expect((await onStack('aftermath', 1, 'Cut')).turn).toBeNull();
    const stomp = await onStack('adventure', 1, 'Stomp');
    expect(stomp.turn).toBeNull();
    expect(stomp.text).toContain('Instant — Adventure');
    expect(stomp.text).toContain('Stomp deals 2 damage to any target.');
    expect(stomp.text).not.toContain('&mdash;');
  });

  test('a pumped creature keeps its scan, with its power and toughness now stuck on, marked as up', async () => {
    const { zoom, unmount } = await zoomed('changed-dfc', 0, 'Delver of Secrets');
    const sticker = zoom.querySelector('[class*="sticker"][class*="up"]');
    expect(sticker?.textContent).toBe('2/2');
    expect(zoom.querySelector('[data-zoom-rules]')).toBeTruthy();
    unmount();
  });

  test('an artifact land made a creature gets a power and toughness sticker, and its new type marked', async () => {
    const { zoom, unmount } = await zoomed('animated', 1, 'Darksteel Citadel');
    expect(zoom.querySelector('[class*="sticker"]')?.textContent).toBe('5/5');
    const gained = [...zoom.querySelectorAll('[data-zoom-rules] [class*="gained"]')].map((element) => element.textContent?.trim());
    expect(gained).toContain('Creature');
    unmount();
  });

  test('a condition the server checks shows a tick when it holds, and a cross when it does not', async () => {
    const met = await zoomed('condition-hints', 0, 'Gideon Blackblade');
    const turn = [...met.zoom.querySelectorAll('[data-tone="good"]')].find((each) => each.textContent?.includes("It's your turn"));
    expect(turn?.querySelector('svg')).toBeTruthy();
    met.unmount();
    const unmet = await zoomed('condition-hints', 0, 'Tide Shaper');
    const island = [...unmet.zoom.querySelectorAll('[data-tone="bad"]')].find((each) => each.textContent?.includes('An opponent controls an Island'));
    expect(island?.querySelector('svg')).toBeTruthy();
    unmet.unmount();
  });

  test('an ability on the stack zooms as its source permanent, its rules the ability alone', async () => {
    const { zoom, unmount } = await zoomed('planeswalker', 1, 'Ability');
    const rules = zoom.querySelector('[data-zoom-rules]')!;
    expect(rules.hasAttribute('data-ability')).toBe(true);
    expect(rules.textContent).toContain('Garruk Wildspeaker');
    expect(rules.textContent).toContain('Activated ability');
    expect(rules.textContent).toContain('Create a 3/3 green Beast creature token');
    // the loyalty abilities that aren't on the stack stay off the panel
    expect(rules.textContent).not.toContain('Untap two target lands');
    expect(zoom.querySelector('figure')).toBeNull();
    unmount();
  });

  test('a split card in hand reads sideways, its rules half by half, each naming itself', async () => {
    const { zoom, unmount } = await zoomed('split-and-battle', 0, 'Fire // Ice');
    expect(zoom.querySelector('[data-read-turn="90"]')).toBeTruthy();
    const halves = [...zoom.querySelectorAll('[data-half]')];
    expect(halves.map((half) => half.getAttribute('data-half'))).toEqual(['Fire', 'Ice']);
    expect(halves[0].textContent).toContain('Fire deals 2 damage');
    unmount();
  });

  test("an aftermath card's reminder keeps its space from the keyword", async () => {
    const { zoom, unmount } = await zoomed('aftermath', 0, 'Cut // Ribbons');
    expect(zoom.querySelector('[data-read-turn]')).toBeNull();
    expect(zoom.querySelector('[data-half="Ribbons"]')?.textContent).toContain('Aftermath (Cast this spell');
    unmount();
  });

  test("a Room's locked door shows its rules, marked locked, with the ability that unlocks it", async () => {
    const { zoom, unmount } = await zoomed('room', 2, 'Bottomless Pool');
    const locked = zoom.querySelector('[data-half="Locker Room"]')!;
    expect(locked.hasAttribute('data-locked')).toBe(true);
    expect(locked.textContent).toContain('Whenever a creature you control deals combat damage');
    expect(locked.textContent).toContain('Unlock the right half');
    expect(zoom.querySelector('[data-half="Bottomless Pool"]')!.hasAttribute('data-locked')).toBe(false);
    unmount();
  });

  test('an Adventure card in hand shows its Adventure too', async () => {
    const { zoom, unmount } = await zoomed('adventure', 0, 'Bonecrusher Giant');
    expect(zoom.querySelector('[data-half="Stomp"]')?.textContent).toContain('Stomp deals 2 damage to any target');
    unmount();
  });

  test("an opponent's Room zooms with both doors, from its looked-up printing", async () => {
    const { zoom, unmount } = await zoomed('room-opponent', 0, 'Bottomless Pool');
    expect(zoom.querySelector('[data-half="Bottomless Pool"]:not([data-locked])')).toBeTruthy();
    expect(zoom.querySelector('[data-half="Locker Room"][data-locked]')?.textContent).toContain('draw a card');
    unmount();
  });

  test("a Room door's trigger carries its door's name and art", async () => {
    const { container, unmount } = await zoomed('room-unlock', 0, 'Ability');
    const item = container.querySelector('li[aria-label^="Ability of Ritual Chamber"]')!;
    expect(item.querySelector('[data-focus="right"]')).toBeTruthy();
    expect(item.querySelector('[class*="band"]')?.textContent).toBe('Ritual Chamber');
    unmount();
  });

  test('a modal spell zooms as the card, its chosen modes listed once, with their targets', async () => {
    const { zoom, unmount } = await zoomed('full-art', 2, "Kozilek's Command");
    const rules = zoom.querySelector('[data-zoom-rules]')!.textContent ?? '';
    expect(rules).toContain('Choose two');
    expect(rules.match(/scries X/g)).toHaveLength(1);
    expect(zoom.textContent).toMatch(/scries X, then draws a card\. → /);
    unmount();
  });

  test("a trigger zooms as its sideways source, turned to read", async () => {
    const { zoom, unmount } = await zoomed('battle', 1, 'Ability');
    expect(zoom.querySelector('[data-read-turn="90"]')).toBeTruthy();
    expect(zoom.querySelector('[data-zoom-rules]')?.textContent).toContain('Invasion');
    unmount();
  });

  test('a spell cast with X, and the permanent it became, show the X paid', async () => {
    const cast = await zoomed('sacrificed-source', 0, 'Engineered Explosives');
    expect(cast.zoom.textContent).toContain('X = 2');
    cast.unmount();
    const permanent = await zoomed('sacrificed-source', 1, 'Engineered Explosives');
    expect(permanent.zoom.textContent).toContain('X = 2');
    expect(permanent.zoom.textContent).toContain('2 × charge');
    permanent.unmount();
  });

  test('an ability whose source was sacrificed shows what the source had as it left the battlefield', async () => {
    const { zoom, unmount } = await zoomed('sacrificed-source', 2, 'Ability');
    // zoomed as the card in the graveyard (the server types it as an ability), the ability's rules beside it
    expect(zoom.querySelector('[data-zoom-rules][data-ability]')?.textContent).toContain('Engineered Explosives');
    expect(zoom.textContent).toContain('As it left the battlefield: 2 × charge');
    // the X is the ability's own line, not repeated among what the source had
    expect(zoom.textContent?.match(/X = 2/g)).toHaveLength(1);
    unmount();
  });

  test('a creature sacrificed to cast a spell shows, in the graveyard, its power as it left the battlefield', async () => {
    const { zoom, unmount } = await zoomed('sacrificed-cause', 1, 'Grizzly Bears');
    expect(zoom.textContent).toContain('As it left the battlefield: 5/5');
    unmount();
    // the spell it paid for is no card that left the battlefield
    const fling = await zoomed('sacrificed-cause', 1, 'Fling');
    expect(fling.zoom.textContent).not.toContain('As it left the battlefield');
    fling.unmount();
  });

  test("a Room door's trigger zooms as the Room, its rules the trigger", async () => {
    const { zoom, unmount } = await zoomed('room-unlock', 0, 'Ability');
    expect(zoom.querySelector('[data-read-turn="90"]')).toBeTruthy();
    expect(zoom.querySelector('[data-half]')).toBeNull();
    expect(zoom.querySelector('[data-zoom-rules]')?.textContent).toContain('Triggered ability');
    unmount();
  });

  test('a flipped card reads upside down, as itself rather than changed from its other half', async () => {
    const { zoom, container, unmount } = await zoomed('flip', 3, 'Tobita, Master of Winds');
    expect(zoom.querySelector('[data-read-turn="180"]')).toBeTruthy();
    expect(zoom.querySelector('[data-change]')).toBeNull();
    expect(zoom.textContent).toContain('Flipped from Student of Elements');
    // its power and toughness aren't raised: 3/3 is what Tobita prints
    expect(container.querySelector('[class*="pt"][class*="up"]')).toBeNull();
    unmount();
  });

  test("a cast half zooms turned the way its own text reads: Ice one way, aftermath's Ribbons the other, Cut upright", async () => {
    const ice = await zoomed('split-and-battle', 1, 'Ice');
    expect(ice.zoom.querySelector('[data-read-turn="90"]')).toBeTruthy();
    ice.unmount();
    const cut = await zoomed('aftermath', 1, 'Cut');
    expect(cut.zoom.querySelector('[data-read-turn]')).toBeNull();
    cut.unmount();
    const ribbons = await zoomed('aftermath', 3, 'Ribbons');
    expect(ribbons.zoom.querySelector('[data-read-turn="-90"]')).toBeTruthy();
    ribbons.unmount();
  });

  test('the rules panel always opens with the card name, cost and type line', async () => {
    const { zoom, unmount } = await zoomed('condition-hints', 0, 'Tide Shaper');
    const rules = zoom.querySelector('[data-zoom-rules]')!;
    expect(rules.querySelector('h3')?.textContent).toContain('Tide Shaper');
    expect(rules.textContent).toContain('Creature — Merfolk Wizard');
    unmount();
  });

  for (const [file, scenario] of Object.entries(FILES)) {
    scenario.captures.forEach((capture, step) => {
      test(`${scenario.id}: ${capture.label}`, async () => {
        const { container, unmount } = render(
          <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={[`/dev/capture?id=${scenario.id}&step=${step}`]}><CaptureScene /></MemoryRouter>
          </QueryClientProvider>,
        );
        await act(async () => {
          await vi.dynamicImportSettled();
          await vi.advanceTimersByTimeAsync(500);
        });
        const shown = objects(capture.view).filter((card) => card.id && container.querySelector(`[data-object-id="${CSS.escape(card.id)}"]`));
        expect(shown.length, `${file}: nothing drawn`).toBeGreaterThan(0);
        for (const card of shown) {
          const anchor = container.querySelector(`[data-object-id="${CSS.escape(card.id!)}"]`)!;
          act(() => useMatchUi.getState().setZoom({ card, x: 400, y: 300, anchor }));
          act(() => vi.advanceTimersByTime(400));
          const zoom = container.querySelector('[class*="zoom"][aria-hidden="true"]');
          expect(zoom, `${scenario.id}: ${card.name} never zoomed`).toBeTruthy();
          // what the server says of its situation always reaches the player
          const { rules, state, hints } = splitRules(card);
          for (const line of state) expect(zoom!.textContent, `${card.name}: "${line}"`).toContain(line);
          for (const hint of hints) expect(zoom!.textContent, `${card.name}: "${hint.text}"`).toContain(hint.text);
          // a card's rules always show beside its scan, the fallback for a printing that's hard to read
          if (rules.length > 0 && !isStackAbility(card) && card.name) {
            expect(zoom!.querySelector('[data-zoom-rules]'), `${card.name}: no rules panel`).toBeTruthy();
          }
        }
        unmount();
      });
    });
  }
});
