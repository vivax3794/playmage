import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { DeckSerializer } from './DeckSerializer';
import { isCommanderFormat } from './formats';
import { metaDecksFor, pickMetaDeck, type MetaDeckIndex } from './metaDecks';

// Legality against a server's card pool and format rules is checked by core/headless/metaDecks.live.test.ts.
const DIR = join(__dirname, '../../../public/meta-decks');
const index = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8')) as MetaDeckIndex;
const formats = [
  'Constructed - Standard', 'Constructed - Pioneer', 'Constructed - Modern', 'Constructed - Legacy',
  'Constructed - Vintage', 'Constructed - Pauper', 'Constructed - Premodern',
  'Variant Magic - Duel Commander', 'Variant Magic - Commander',
];
const basics = new Set([
  'Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes',
  'Snow-Covered Plains', 'Snow-Covered Island', 'Snow-Covered Swamp', 'Snow-Covered Mountain', 'Snow-Covered Forest',
]);
const anyNumber = new Set(['Hare Apparent', 'Relentless Rats']);

describe('shipped AI deck pool', () => {
  test('the two Commander pools have distinct commanders', () => {
    const commanders = formats.filter(isCommanderFormat).map((format) => new Set(metaDecksFor(index.decks, format)
      .flatMap((entry) => DeckSerializer.importDeck(readFileSync(join(DIR, entry.file), 'utf8')).sideboard)
      .map((card) => card.cardName)));
    expect([...commanders[0]].filter((name) => commanders[1].has(name))).toEqual([]);
  });

  test('the index and deck files match, with no duplicate entries', () => {
    const files = index.decks.map((deck) => deck.file);
    expect(new Set(files).size).toBe(files.length);
    expect([...files].sort()).toEqual(readdirSync(DIR).filter((file) => file.endsWith('.dck')).sort());
    expect([...new Set(index.decks.map((deck) => deck.format))].sort()).toEqual([...formats].sort());
  });

  test.each(formats)('%s has a varied pool whose every deck can be drawn', (format) => {
    const pool = metaDecksFor(index.decks, format);
    expect(pool.length).toBeGreaterThanOrEqual(12);
    expect(pool.length).toBeLessThanOrEqual(20);
    expect([...new Set(pool.map((deck) => deck.tier))].sort()).toEqual(['fun', 'meta', 'rogue']);
    const taken = new Set<string>();
    for (let i = 0; i < pool.length; i++) {
      const picked = pickMetaDeck(index.decks, format, taken, () => 0)!;
      expect(picked).not.toBeNull();
      expect(taken.has(picked.file)).toBe(false);
      taken.add(picked.file);
    }
    expect(pickMetaDeck(index.decks, format, taken)).toBeNull();
  });

  test.each(index.decks)('$file parses with the right sizes and copy counts', (entry) => {
    expect(entry.file).toMatch(/^[a-z0-9_-]+\.dck$/);
    expect(['meta', 'rogue', 'fun']).toContain(entry.tier);
    expect(entry.source.length).toBeGreaterThan(0);
    expect(Number.isFinite(entry.share) && entry.share >= 0).toBe(true);
    const text = readFileSync(join(DIR, entry.file), 'utf8');
    const lines = text.trim().split(/\r?\n/);
    expect(lines.shift()).toBe(`NAME:${entry.name}`);
    for (const line of lines) expect(line).toMatch(/^(SB: )?[1-9]\d* \[[^:\]]+:[^\]]+\] .+$/);
    const deck = DeckSerializer.importDeck(text);
    const all = [...deck.cards, ...deck.sideboard];
    expect(all).toHaveLength(lines.length);
    expect(deck.name).toBe(entry.name);
    const commander = isCommanderFormat(entry.format);
    const main = deck.cards.reduce((sum, card) => sum + card.amount, 0);
    const side = deck.sideboard.reduce((sum, card) => sum + card.amount, 0);
    expect(entry.cards).toBe(commander ? 100 : 60);
    expect(main + (commander ? side : 0)).toBe(entry.cards);
    if (commander) {
      // The shipped pool uses single commanders; partners need an additional compatibility check before inclusion.
      expect(side).toBe(1);
    } else {
      expect(side).toBeLessThanOrEqual(15);
    }
    const counts = new Map<string, number>();
    for (const card of all) counts.set(card.cardName, (counts.get(card.cardName) ?? 0) + card.amount);
    for (const [name, count] of counts) {
      if (!basics.has(name) && !anyNumber.has(name)) expect(count, name).toBeLessThanOrEqual(commander ? 1 : 4);
    }
    expect(all.some((card) => card.cardName === entry.cover.name && card.setCode === entry.cover.setCode && card.cardNumber === entry.cover.cardNumber)).toBe(true);
  });
});
