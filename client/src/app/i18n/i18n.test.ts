// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { registerMessages, t } from '.';

describe('i18n store', () => {
  test('the entry catalog is there from the start', () => {
    expect(t('shell.signOut')).toBe('Sign out');
  });

  test("a lazy screen's English is found once it registers", () => {
    expect(t('events.title')).toBe('events.title');
    registerMessages({ 'events.title': 'Events' });
    expect(t('events.title')).toBe('Events');
  });
});
