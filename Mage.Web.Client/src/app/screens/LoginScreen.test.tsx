// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, test } from 'vitest';
import { useLooks } from '../looks/looks';
import { PLAIN_SLEEVES } from '../ui/sleeves';
import { LoginScreen } from './LoginScreen';

function login() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><LoginScreen /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LoginScreen', () => {
  afterEach(cleanup);

  test('the deck by the seat wears your sleeve', () => {
    const dye = PLAIN_SLEEVES[3];
    useLooks.setState({ mine: { sleeve: dye } });
    const { container } = login();
    const sleeves = [...container.querySelectorAll<HTMLElement>('[style*="--sleeve"]')].map((card) => card.style.getPropertyValue('--sleeve'));
    expect(sleeves.length).toBeGreaterThan(0);
    expect(new Set(sleeves)).toEqual(new Set([dye]));
  });

  test('the seat plate shows only the name', () => {
    const { container } = login();
    expect(container.textContent).not.toMatch(/\b20\b/);
  });
});
