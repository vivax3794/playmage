import { describe, expect, it } from 'vitest';
import { visibleMiddle } from './stageContext';

describe('visibleMiddle', () => {
  const card = { top: 100, bottom: 365 };

  it('points at the strip that shows above the next object', () => {
    expect(visibleMiddle(card, { top: 134, bottom: 400 }, null)).toBe(117);
  });
  it('keeps to the part the scrolling list shows', () => {
    expect(visibleMiddle(card, { top: 134, bottom: 400 }, { top: 120, bottom: 800 })).toBe(127);
  });
  it('points at the nearest edge of the list when the object is scrolled out of sight', () => {
    expect(visibleMiddle(card, { top: 134, bottom: 400 }, { top: 200, bottom: 800 })).toBe(200);
    expect(visibleMiddle({ top: 900, bottom: 1165 }, { top: 934, bottom: 1200 }, { top: 200, bottom: 800 })).toBe(800);
  });
  it('points at the middle of an object nothing covers', () => {
    expect(visibleMiddle(card, null, null)).toBe(232.5);
  });
});
