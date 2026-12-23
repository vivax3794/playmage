// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { registerMessages } from '../i18n';
import settingsMessages from '../i18n/en/settings';
import { useLooks } from '../looks/looks';
import { DEFAULT_SETTINGS, useSettings } from '../stores/settings';
import { LooksSettings } from './LooksSettings';

registerMessages(settingsMessages);

describe('LooksSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    useLooks.setState({ mine: {}, theirs: {} });
    useSettings.getState().update({ ...DEFAULT_SETTINGS });
  });

  afterEach(cleanup);

  test('picks your default sleeve and the sleeve for opponents', () => {
    render(<LooksSettings />);
    fireEvent.click(screen.getByRole('tab', { name: 'Sleeve' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Orrery' }));
    expect(useLooks.getState().mine).toEqual({ sleeve: 'back-orrery' });
    expect(useLooks.getState().theirs).toEqual({});

    fireEvent.click(screen.getByRole('radio', { name: "Opponents'" }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ukiyo Tides' }));
    expect(useLooks.getState().theirs).toEqual({ sleeve: 'set-ukiyo-tides' });
    expect(useLooks.getState().mine).toEqual({ sleeve: 'back-orrery' });
  });

  test('the table is one look for every seat: the playmat, the opponents half and the art', () => {
    render(<QueryClientProvider client={new QueryClient()}><LooksSettings /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('tab', { name: 'Table' }));
    expect(screen.queryByRole('radio', { name: "Opponents'" })).toBeNull();

    const playmats = screen.getByRole('radiogroup', { name: 'Playmat' });
    fireEvent.click(within(playmats).getByRole('radio', { name: 'Clockwork Mat' }));
    expect(useSettings.getState().settings.matCloth).toBe('clockwk-mat');

    const theirs = screen.getByRole('radiogroup', { name: "Opponents' half" });
    expect(within(theirs).queryByRole('radio', { name: 'Clockwork Mat' })).toBeNull();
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

  test('offers sleeves and the table, nothing else', () => {
    render(<LooksSettings />);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Sleeve', 'Table']);
  });
});
