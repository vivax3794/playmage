import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { useCloseZoomOnQuestion, useMatchUi } from './matchUi';

describe('useCloseZoomOnQuestion', () => {
  const zoom = { card: { id: 'bolt', name: 'Kozilek\'s Command' } as CardView, x: 10, y: 10 };
  beforeEach(() => useMatchUi.setState({ zoom: null }));

  it('closes a zoom left from before when a question opens over the table', () => {
    useMatchUi.setState({ zoom });
    const { rerender } = renderHook(({ question, open }) => useCloseZoomOnQuestion(question, open), { initialProps: { question: {} as object, open: false } });
    expect(useMatchUi.getState().zoom).toBe(zoom);
    rerender({ question: { kind: 'chooseMode' }, open: true });
    expect(useMatchUi.getState().zoom).toBeNull();
  });

  it('leaves zooming cards inside the open question alone', () => {
    const question = { kind: 'chooseMode' };
    const { rerender } = renderHook(({ open }) => useCloseZoomOnQuestion(question, open), { initialProps: { open: true } });
    act(() => useMatchUi.setState({ zoom }));
    rerender({ open: true });
    expect(useMatchUi.getState().zoom).toBe(zoom);
  });
});
