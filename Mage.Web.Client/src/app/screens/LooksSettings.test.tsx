// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { registerMessages } from '../i18n';
import settingsMessages from '../i18n/en/settings';
import { useLooks } from '../looks/looks';
import { setCatalog } from '../ui/cosmeticsCatalog';
import { LooksSettings } from './LooksSettings';

registerMessages(settingsMessages);

describe('LooksSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    useLooks.setState({ mine: {}, theirs: {} });
    setCatalog([
      { kind: 'avatar', id: 'owl', name: 'Owl' },
      { kind: 'arrow', id: 'ember', name: 'Ember', color: '#ff6600' },
      { kind: 'sleeve', id: 'set-tides', name: 'Tides', color: '#2c4a8c', series: 'tides' },
      { kind: 'playmat', id: 'tide-mat', name: 'Tide Mat' },
      { kind: 'cardstyle', id: 'tides-bolt', name: 'Lightning Bolt', card: 'Lightning Bolt', series: 'tides' },
    ]);
  });

  afterEach(cleanup);

  test('chooses for your side or for opponents', () => {
    render(<LooksSettings />);
    fireEvent.click(screen.getByRole('radio', { name: 'Owl' }));
    expect(useLooks.getState().mine.avatar).toBe('owl');
    expect(useLooks.getState().theirs.avatar).toBeUndefined();

    fireEvent.click(screen.getByRole('radio', { name: "Opponents'" }));
    expect(screen.getByRole('radio', { name: 'Owl' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('tab', { name: 'Battlefield' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ember' }));
    expect(useLooks.getState().theirs.arrow).toBe('ember');

    const arrows = screen.getByRole('radiogroup', { name: 'Attack arrow' });
    fireEvent.click(arrows.querySelector('[aria-checked="false"]')!);
    expect(useLooks.getState().theirs).toEqual({});
  });

  test('picks sleeves and playmats only for opponents', () => {
    render(<LooksSettings />);
    fireEvent.click(screen.getByRole('tab', { name: 'Table' }));
    expect(screen.queryByRole('radio', { name: 'Tides' })).toBeNull();
    screen.getByText('Your sleeves are chosen per deck, on the Decks screen.');

    fireEvent.click(screen.getByRole('radio', { name: "Opponents'" }));
    fireEvent.click(screen.getByRole('radio', { name: 'Tides' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Tide Mat' }));
    expect(useLooks.getState().theirs).toEqual({ sleeve: 'set-tides', cloth: 'tide-mat' });
  });

  test('wears a card style on its card, under its set, and takes it off again', () => {
    render(<LooksSettings />);
    fireEvent.click(screen.getByRole('tab', { name: 'Card styles' }));
    screen.getByRole('heading', { name: 'Tides' });
    const style = screen.getByRole('radio', { name: /Lightning Bolt/ });
    fireEvent.click(style);
    expect(useLooks.getState().mine.cardStyles).toEqual({ 'Lightning Bolt': 'tides-bolt' });
    fireEvent.click(style);
    expect(useLooks.getState().mine).toEqual({});
  });
});
