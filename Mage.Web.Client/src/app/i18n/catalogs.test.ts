import { describe, expect, test } from 'vitest';
import about from './en/about';
import ai from './en/ai';
import core from './en/core';
import events from './en/events';
import match from './en/match';
import settings from './en/settings';
import social from './en/social';
import guide from './en/guide';
import { createTranslator, type Message } from './translate';

const english: Record<string, Message> = { ...core, ...settings, ...events, ...about, ...ai, ...match, ...social, ...guide };

describe('catalogs', () => {
  test('namespaces do not reuse a key', () => {
    const count = [core, settings, events, about, ai, match, social, guide].reduce((total, catalog) => total + Object.keys(catalog).length, 0);
    expect(Object.keys(english)).toHaveLength(count);
  });

  test('plural messages have an "other" form', () => {
    for (const message of Object.values(english)) {
      if (typeof message !== 'string') expect(message.other).toBeTruthy();
    }
  });

  test('plural messages pick their form', () => {
    const t = createTranslator({ locale: 'en', messages: {}, fallback: english });
    expect(t('match.viewer.copies', { count: 1 })).toBe('1 copy');
    expect(t('match.viewer.copies', { count: 3 })).toBe('3 copies');
  });
});
