// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { registerMessages } from '../i18n';
import settingsMessages from '../i18n/en/settings';
import { useLooks } from '../looks/looks';
import { DEFAULT_SETTINGS, useSettings } from '../stores/settings';
import { setCatalog } from '../ui/cosmeticsCatalog';
import { LooksSettings } from './LooksSettings';

registerMessages(settingsMessages);

describe('LooksSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    useLooks.setState({ mine: {}, theirs: {} });
    useSettings.getState().update({ ...DEFAULT_SETTINGS });
    setCatalog([
      { kind: 'avatar', id: 'owl', name: 'Owl' },
      { kind: 'arrow', id: 'ember', name: 'Ember', color: '#ff6600' },
      { kind: 'sleeve', id: 'set-tides', name: 'Tides', color: '#2c4a8c', series: 'tides' },
      { kind: 'playmat', id: 'tide-mat', name: 'Tide Mat', dye: '#2c4a8c', shades: ['#000', '#111', '#222', '#333', '#444', '#555', '#666'] },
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

  test('picks your default sleeve and the sleeve for opponents', () => {
    render(<LooksSettings />);
    fireEvent.click(screen.getByRole('tab', { name: 'Sleeve' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Orrery' }));
    expect(useLooks.getState().mine).toEqual({ sleeve: 'back-orrery' });

    fireEvent.click(screen.getByRole('radio', { name: "Opponents'" }));
    fireEvent.click(screen.getByRole('radio', { name: 'Tides' }));
    expect(useLooks.getState().theirs).toEqual({ sleeve: 'set-tides' });
  });

  test('the table is one look for every seat: the playmat, the opponents half and the art', () => {
    render(<QueryClientProvider client={new QueryClient()}><LooksSettings /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('tab', { name: 'Table' }));
    expect(screen.queryByRole('radio', { name: "Opponents'" })).toBeNull();

    const playmats = screen.getByRole('radiogroup', { name: 'Playmat' });
    fireEvent.click(within(playmats).getByRole('radio', { name: 'Tide Mat' }));
    expect(useSettings.getState().settings.matCloth).toBe('tide-mat');

    const theirs = screen.getByRole('radiogroup', { name: "Opponents' half" });
    expect(within(theirs).queryByRole('radio', { name: 'Tide Mat' })).toBeNull();
    fireEvent.click(within(theirs).getByRole('radio', { name: 'Navy' }));
    expect(useSettings.getState().settings.theirCloth).toBe('navy');
    fireEvent.click(within(theirs).getByRole('radio', { name: 'Same as yours' }));
    expect(useSettings.getState().settings.theirCloth).toBe('same');

    const art = screen.getByRole('combobox', { name: 'Art' });
    expect(within(art).getByRole('option', { name: "The playmat's painting" }).hasAttribute('disabled')).toBe(false);
    fireEvent.change(art, { target: { value: 'painting' } });
    expect(useSettings.getState().settings.matArt).toBe('painting');
    fireEvent.click(within(playmats).getByRole('radio', { name: 'Green' }));
    expect(within(art).getByRole('option', { name: "The playmat's painting" }).hasAttribute('disabled')).toBe(true);
  });

  test('offers no card styles or land styles', () => {
    render(<LooksSettings />);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Avatar', 'Frame', 'Sleeve', 'Table', 'Battlefield']);
  });
});
