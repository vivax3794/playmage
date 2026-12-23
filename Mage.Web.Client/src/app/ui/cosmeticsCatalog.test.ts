import { describe, expect, test } from 'vitest';
import { catalogItem, useCosmetics } from './cosmeticsCatalog';

describe('cosmetics catalog', () => {
  test("holds the capsule sets' sleeves and pieces beside the bundled catalog, each once", () => {
    expect(catalogItem('sleeve', 'set-ukiyo-tides')?.color).toBe('#2c4a8c');
    expect(catalogItem('playmat', 'clockwk-mat')?.shades).toHaveLength(7);
    const items = useCosmetics.getState().items;
    expect(items.some((item) => item.kind === 'cardstyle' || item.kind === 'land')).toBe(false);
    expect(new Set(items.map((item) => `${item.kind}:${item.id}`)).size).toBe(items.length);
  });
});
