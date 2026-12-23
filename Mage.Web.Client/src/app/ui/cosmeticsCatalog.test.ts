import { describe, expect, test } from 'vitest';
import { catalogItem, catalogOf } from './cosmeticsCatalog';

describe('cosmetics catalog', () => {
  test("holds the capsule sets' sleeves and pieces beside the bundled catalog, each once", () => {
    expect(catalogItem('sleeve', 'set-ukiyo-tides')?.color).toBe('#2c4a8c');
    expect(catalogItem('playmat', 'clockwk-mat')?.shades).toHaveLength(7);
    const items = [...catalogOf('sleeve'), ...catalogOf('playmat')];
    expect(new Set(items.map((item) => `${item.kind}:${item.id}`)).size).toBe(items.length);
  });
});
