import { describe, expect, test } from 'vitest';
import about from './en/about';
import ai from './en/ai';
import core from './en/core';
import events from './en/events';
import match from './en/match';
import settings from './en/settings';
import social from './en/social';
import guide from './en/guide';
import changes from './en/changes';
import es from './es';
import { createTranslator, type Message } from './translate';

const english: Record<string, Message> = { ...core, ...settings, ...events, ...about, ...ai, ...match, ...social, ...guide, ...changes };

const placeholders = (message: Message) =>
  new Set((typeof message === 'string' ? [message] : Object.values(message)).flatMap((text) => [...(text ?? '').matchAll(/\{(\w+)\}/g)].map((match) => match[1])));

describe('catalogs', () => {
  test('English namespaces do not reuse a key', () => {
    const count = [core, settings, events, about, ai, match, social, guide, changes].reduce((total, catalog) => total + Object.keys(catalog).length, 0);
    expect(Object.keys(english)).toHaveLength(count);
  });

  test('Spanish has every English key, and nothing else', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(english).sort());
  });

  test('Spanish keeps every placeholder English uses', () => {
    const lost = Object.entries(english).flatMap(([key, message]) => {
      const translated = placeholders((es as Record<string, Message>)[key]);
      return [...placeholders(message)].filter((name) => !translated.has(name)).map((name) => `${key}: {${name}}`);
    });
    expect(lost).toEqual([]);
  });

  test('plural messages have an "other" form', () => {
    for (const message of [...Object.values(english), ...Object.values(es)]) {
      if (typeof message !== 'string') expect(message.other).toBeTruthy();
    }
  });

  test.each([
    ['en', english, '1 copy', '3 copies'],
    ['es', es, '1 copia', '3 copias'],
  ] as const)('plural messages pick their form in %s', (locale, messages, one, other) => {
    const t = createTranslator({ locale, messages, fallback: english });
    expect(t('match.viewer.copies', { count: 1 })).toBe(one);
    expect(t('match.viewer.copies', { count: 3 })).toBe(other);
  });
});
