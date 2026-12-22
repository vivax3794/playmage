import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test } from 'vitest';
import { ChangesScreen } from './ChangesScreen';

describe('ChangesScreen', () => {
  test('says the fork is written by AI', () => {
    render(<MemoryRouter><ChangesScreen /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Written by AI' })).toBeTruthy();
  });

  test('every picture it shows is in public/changes', () => {
    const { container } = render(<MemoryRouter><ChangesScreen /></MemoryRouter>);
    const sources = [...container.querySelectorAll('img')].map((image) => image.getAttribute('src')!);
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) expect(existsSync(join(process.cwd(), 'public', source)), source).toBe(true);
  });

  test('the slider moves the cut between the two pictures', () => {
    const { container } = render(<MemoryRouter><ChangesScreen /></MemoryRouter>);
    const slider = screen.getAllByRole('slider')[0];
    fireEvent.change(slider, { target: { value: '20' } });
    expect((container.querySelector('figure') as HTMLElement).style.getPropertyValue('--split')).toBe('20%');
  });
});
