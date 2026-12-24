// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, test } from 'vitest';
import { AboutScreen } from './AboutScreen';

function about(sourceRepo: string | null) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><AboutScreen sourceRepo={sourceRepo} /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AboutScreen', () => {
  afterEach(cleanup);

  test('credits XMage, Playmat and Nexus with links', () => {
    about(null);
    expect(screen.getByRole('heading', { name: 'About Playmage' })).toBeTruthy();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining([
      'https://github.com/magefree/mage',
      'https://github.com/arcanite24/playmat',
      'https://github.com/Adamychen/xmage-nexus',
    ]));
    expect(screen.queryByRole('link', { name: 'its repository' })).toBeNull();
  });

  test("links Playmage's own source when the build names a repository", () => {
    about('https://github.com/example/playmage');
    expect(screen.getByRole('link', { name: 'its repository' }).getAttribute('href')).toBe('https://github.com/example/playmage');
  });
});
