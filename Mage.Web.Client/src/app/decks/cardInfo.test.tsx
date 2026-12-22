// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { CardView, PermanentView } from '../../protocol/generated/views';
import { useCardInfoStore, useLookedUpPrinting } from './cardInfo';

const lookupCards = vi.hoisted(() => vi.fn<(query: unknown[]) => Promise<CardView[]>>());
vi.mock('../connection', () => ({ api: { lookupCards } }));

afterEach(() => {
  cleanup();
  lookupCards.mockReset();
  useCardInfoStore.setState({ info: new Map(), missing: new Set() });
});

const printing: CardView = { name: 'Vampire Nighthawk', expansionSetCode: 'FDN', cardNumber: '757', rules: ['Flying', 'Deathtouch', 'Lifelink'] } as CardView;
const frog = { id: 'p1', name: 'Vampire Nighthawk', expansionSetCode: 'FDN', cardNumber: '757', rules: [] } as unknown as PermanentView;

test('looks up the printing of a permanent the server sends without one', async () => {
  lookupCards.mockResolvedValue([printing]);
  const { result } = renderHook(() => useLookedUpPrinting(frog));
  await act(async () => {});
  expect(lookupCards).toHaveBeenCalledWith([{ cardName: 'Vampire Nighthawk', setCode: 'FDN', cardNumber: '757', amount: 1 }]);
  expect(result.current).toBe(printing);
});

test.each([
  ['comes with its printing', { original: printing }],
  ['is a copy', { copy: true }],
  ['is face down', { faceDown: true }],
  ['is a token', { isToken: true }],
])('looks up nothing for a permanent that %s', async (_, extra) => {
  const { result } = renderHook(() => useLookedUpPrinting({ ...frog, ...extra } as PermanentView));
  await act(async () => {});
  expect(lookupCards).not.toHaveBeenCalled();
  expect(result.current).toBeUndefined();
});
