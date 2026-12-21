import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import type { GameSessionState } from '../../core/game/gameSession';
import type { PlayerBoard } from './boardModel';
import { useMatchUi } from './matchUi';
import { tapPreviewFor, useTapPreview } from './useTapPreview';

const TEMPLE = ['{T}: Add {C}.', '{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.'];
const permanent = (id: string, name: string, rules: string[], extra: Partial<PermanentView> = {}) => ({ id, name, rules, ...extra }) as PermanentView;
const card = (id: string, name: string, cost: string[], extra: Partial<CardView> = {}) => ({ id, name, manaCostLeftStr: cost, ...extra }) as CardView;

const temple = permanent('temple', 'Eldrazi Temple', TEMPLE);
const wastes = (id: string) => permanent(id, 'Wastes', ['{T}: Add {C}.']);
const seer = card('seer', 'Thought-Knot Seer', ['{3}', '{C}']);

describe('tapPreviewFor', () => {
  it('marks what auto-pay would tap, and the restricted mana it would try', () => {
    const board = [temple, wastes('w1'), wastes('w2'), wastes('w3')];
    expect(tapPreviewFor(seer, board, null, {})).toEqual({ temple: 'try', w1: 'tap', w2: 'tap' });
    expect(tapPreviewFor(seer, board, null, { answers: [{ source: 'Eldrazi Temple', ability: TEMPLE[1], spell: 'Thought-Knot Seer', activating: false, pays: false }] }))
      .toEqual({ temple: 'tap', w1: 'tap', w2: 'tap', w3: 'tap' });
  });

  it('leaves tapped sources out, and shows nothing when nothing pays', () => {
    expect(tapPreviewFor(card('bolt', 'Wastes Walker', ['{2}']), [wastes('w1'), { ...wastes('w2'), tapped: true }], null, {})).toBeNull();
  });

  it('keeps the colors the rest of the hand needs', () => {
    const forest = (id: string) => permanent(id, 'Forest', [], { subTypes: ['FOREST'] });
    const mountain = permanent('m', 'Mountain', [], { subTypes: ['MOUNTAIN'] });
    const view = { myHand: { bolt: card('bolt', 'Lightning Bolt', ['{R}']) } } as unknown as GameView;
    expect(tapPreviewFor(card('bear', 'Grizzly Bears', ['{1}', '{G}']), [forest('f1'), mountain, forest('f2')], view, {})).toEqual({ f1: 'tap', f2: 'tap' });
  });

  it('shows nothing for X, or when the colors of mana spent matter', () => {
    expect(tapPreviewFor(card('fireball', 'Fireball', ['{X}', '{R}']), [wastes('w1')], null, {})).toBeNull();
    expect(tapPreviewFor(card('cc', 'Radiant Flames', ['{2}'], { rules: ['Converge — deals X damage.'] }), [wastes('w1'), wastes('w2')], null, {})).toBeNull();
  });
});

describe('useTapPreview', () => {
  beforeEach(() => useMatchUi.setState({ zoom: null, dragging: null, tapPreview: null }));
  const me = { back: [{ members: [temple, wastes('w1'), wastes('w2'), wastes('w3')] }], front: [] } as unknown as PlayerBoard;
  const state = (mode: string) => ({
    view: { myHand: { seer } },
    interaction: { mode, clickable: new Map([['seer', {}]]), selected: new Set() },
    awaitingServer: false,
    playerId: 'me',
  }) as unknown as GameSessionState;

  it('previews the hovered hand card while it can be cast, and clears when it can\'t', () => {
    const { rerender } = renderHook(({ current }) => useTapPreview(current, me, true), { initialProps: { current: state('priority') } });
    expect(useMatchUi.getState().tapPreview).toBeNull();
    act(() => useMatchUi.setState({ zoom: { card: seer, x: 0, y: 0 } }));
    expect(useMatchUi.getState().tapPreview).toEqual({ temple: 'try', w1: 'tap', w2: 'tap' });
    rerender({ current: state('payMana') });
    expect(useMatchUi.getState().tapPreview).toBeNull();
  });
});
