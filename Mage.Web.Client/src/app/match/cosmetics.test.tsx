import { act, fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { loadTestCatalog } from '../../test/catalog';
import { useSettings } from '../stores/settings';
import { setCatalog } from '../ui/cosmeticsCatalog';
import { CardFace } from '../ui/CardFace';
import { PlayerPlate } from './PlayerPlate';
import { MatPrint } from './MatPrint';
import { clothOf, matArtOf } from './playmats';

vi.mock('../ui/MatPrint', () => ({ MatPrint: () => <div data-testid="deck-print" /> }));

beforeEach(() => {
  loadTestCatalog();
  useSettings.getState().update({ paintedArt: true });
});

describe('battlefield cosmetics', () => {
  test('a seat shows its initial, with no painted avatar or frame', () => {
    const { container } = render(<PlayerPlate player={{ playerId: 'me', name: 'Alice' }} isMe targetable={false} selected={false} deciding={false} onClick={() => undefined} />);
    expect(container.textContent).toContain('A');
    expect(container.querySelector('img')).toBeNull();
  });

  test("a catalog playmat's painting prints across the table, with the deck print as the missing-image and art-off fallback", () => {
    const cover = { name: 'Forest', setCode: 'M21', cardNumber: '274' };
    const sand = clothOf('sand');
    expect(sand.career).toBe(true);
    const art = matArtOf('painting', sand, cover, null);
    const { container, getByTestId, rerender } = render(<MatPrint art={art} />);
    const image = container.querySelector('img')!;
    expect(image.getAttribute('src')).toBe('/career-art/playmat/sand.webp');
    fireEvent.error(image);
    expect(getByTestId('deck-print')).toBeTruthy();
    act(() => useSettings.getState().update({ paintedArt: false }));
    rerender(<MatPrint key="art-off" art={art} />);
    expect(container.querySelector('img')).toBeNull();
    expect(getByTestId('deck-print')).toBeTruthy();
  });

  test("a sleeve's painted back shows on every hidden card and falls back to the weave", () => {
    const sleeve = 'copper';
    const { container, rerender } = render(<><CardFace card={{}} hidden sleeve={sleeve} /><CardFace card={{}} hidden sleeve={sleeve} /></>);
    const images = container.querySelectorAll('img[src="/career-art/sleeve/copper.webp"]');
    expect(images.length).toBe(2);
    images.forEach((image) => fireEvent.error(image));
    expect(container.querySelectorAll('[data-art]').length).toBe(0);
    act(() => useSettings.getState().update({ paintedArt: false }));
    rerender(<CardFace card={{}} hidden sleeve={sleeve} />);
    expect(container.querySelector('img')).toBeNull();
  });

  test('card backs refresh when their sleeve arrives in the catalog', () => {
    setCatalog([]);
    const { container } = render(<CardFace card={{}} hidden sleeve="#6e3f24" />);
    expect(container.querySelector('img')).toBeNull();
    act(() => { loadTestCatalog(); });
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/career-art/sleeve/copper.webp');
  });
});
