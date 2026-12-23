import { QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GameSession } from '../../core/game/gameSession';
import { EventBus } from '../../core/rpc/EventBus';
import { loadTestCatalog } from '../../test/catalog';
import { api, rpc } from '../connection';
import { queryClient } from '../queries';
import { useDecks } from '../stores/decks';
import { usePlay } from '../stores/play';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import { useLooks } from '../looks/looks';
import { MatchStage } from './MatchStage';
import type { MatArt } from './playmats';

vi.mock('./MatPrint', () => ({
  MatPrint: ({ art }: { art: MatArt }) => (art ? <div data-table-art={'painting' in art ? art.painting : art.card.name} /> : null),
}));

beforeEach(() => {
  vi.useFakeTimers();
  loadTestCatalog();
  queryClient.setQueryData(['serverInfo'], { accounts: true });
  useSession.setState({ phase: 'signedIn', userName: 'Alice' });
  usePlay.setState({ deckId: 'starter:test', returnPath: null });
  useDecks.setState({
    saved: [], sleeves: { 'starter:test': '#6e3f24' },
    starters: [{ file: 'test', name: 'Test', cards: 60, cover: { name: 'Forest', setCode: 'M21', cardNumber: '274' } }],
  });
  useSettings.getState().update({ matCloth: 'green', theirCloth: 'shade', matArt: 'deck', matCard: null, sound: false });
  useLooks.setState({ mine: { sleeve: '#20302b' }, theirs: { sleeve: '#1f2a44' } });
});

afterEach(() => {
  queryClient.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
});

function match(watch = false) {
  const bus = new EventBus(rpc);
  const session = new GameSession(api, bus, { gameId: 'g1', playerId: watch ? null : 'me', mode: watch ? 'watch' : 'play' });
  const state = {
    ...session.getState(),
    view: { players: [
      { playerId: 'me', name: 'Alice', life: 20, handCount: 1 },
      { playerId: 'them', name: 'Bob', life: 20, handCount: 1 },
    ] },
  };
  const rendered = render(<QueryClientProvider client={queryClient}><MemoryRouter><MatchStage session={session} state={state} /></MemoryRouter></QueryClientProvider>);
  return { ...rendered, dispose: () => { rendered.unmount(); session.dispose(); bus.dispose(); } };
}

test('the own seat uses the deck sleeve over the chosen look', () => {
  const { container, dispose } = match();
  const ownPlate = container.querySelector('[data-object-id="me"]');
  expect(ownPlate?.getAttribute('style')).toContain('#6e3f24');
  act(() => useDecks.setState({ sleeves: { 'starter:test': '#24403f' } }));
  expect(ownPlate?.getAttribute('style')).toContain('#24403f');
  act(() => useLooks.getState().choose('mine', { sleeve: '#5a2320' }));
  expect(ownPlate?.getAttribute('style')).toContain('#24403f');
  dispose();
});

test('the table carries one print across both halves, and the opponents half takes its own cloth', () => {
  const { container, dispose } = match();
  const prints = () => [...container.querySelectorAll('[data-table-art]')].map((print) => print.getAttribute('data-table-art'));
  const theirHalf = () => container.querySelector('[style*="--their-950"]')?.getAttribute('style') ?? null;
  expect(prints()).toEqual(['Forest']);
  act(() => useSettings.getState().update({ matArt: 'card', matCard: { name: 'Island', setCode: 'M21', cardNumber: '264' } }));
  expect(prints()).toEqual(['Island']);
  act(() => useSettings.getState().update({ matArt: 'none' }));
  expect(prints()).toEqual([]);
  act(() => useSettings.getState().update({ matCloth: 'green', theirCloth: 'same' }));
  expect(theirHalf()).toBeNull();
  act(() => useSettings.getState().update({ theirCloth: 'navy' }));
  expect(theirHalf()).toContain('#070a10');
  act(() => useSettings.getState().update({ theirCloth: 'shade' }));
  expect(theirHalf()).not.toBeNull();
  dispose();
});

test('watching gives every seat the opponent look and contrasts identical sleeves', () => {
  useLooks.setState({ theirs: { sleeve: '#1f2a44' } });
  const { container, dispose } = match(true);
  const ownPlate = container.querySelector('[data-object-id="me"]');
  const theirPlate = container.querySelector('[data-object-id="them"]');
  expect(ownPlate?.getAttribute('style')).toContain('#1f2a44');
  expect(theirPlate?.getAttribute('style')).not.toContain('#1f2a44');
  dispose();
});

test('4-player tables place opponent names above their land row and outline the active player board', () => {
  const bus = new EventBus(rpc);
  const session = new GameSession(api, bus, { gameId: 'g4', playerId: 'me', mode: 'play' });
  const state = {
    ...session.getState(),
    view: {
      activePlayerId: 'p2',
      players: [
        { playerId: 'me', name: 'Alice', life: 40, handCount: 7, isActive: false },
        { playerId: 'p2', name: 'Kismet', life: 40, handCount: 7, isActive: true },
        { playerId: 'p3', name: 'AI 1', life: 40, handCount: 7, isActive: false, isHuman: false },
        { playerId: 'p4', name: 'AI 2', life: 40, handCount: 7, isActive: false, isHuman: false },
      ],
    },
  };
  const { container, dispose } = (() => {
    const rendered = render(<QueryClientProvider client={queryClient}><MemoryRouter><MatchStage session={session} state={state} /></MemoryRouter></QueryClientProvider>);
    return { ...rendered, dispose: () => { rendered.unmount(); session.dispose(); bus.dispose(); } };
  })();

  const seatNames = [...container.querySelectorAll('[class*="seatName"]')].filter((el) => el.textContent && !el.className.includes('Active') || el.textContent === 'Kismet');
  const kismetLabel = [...container.querySelectorAll('span')].find((el) => el.textContent === 'Kismet' && el.className.includes('seatName')) as HTMLElement | undefined;
  expect(kismetLabel).toBeTruthy();
  expect(seatNames.length).toBeGreaterThanOrEqual(3);
  const landRows = [...container.querySelectorAll('[data-label="Lands & permanents"]')] as HTMLElement[];
  const kismetLandsTop = parseFloat(landRows[0].style.top);
  expect(parseFloat(kismetLabel!.style.top)).toBeLessThan(kismetLandsTop);

  // active turn frame is rendered for the active player's board only
  const activeFrames = container.querySelectorAll('[class*="activeBoard"]');
  expect(activeFrames).toHaveLength(1);
  dispose();
});
