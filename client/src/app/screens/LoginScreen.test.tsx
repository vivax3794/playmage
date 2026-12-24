// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFakeConnection, type FakeConnection } from '../../test/fakeConnection';

const SERVERS = [
  { id: 'beta-local', host: 'localhost', port: 17171, local: true, release: '1.4.63V2', ready: true },
  { id: 'ymage', host: 'ymage.matoro.cc', port: 13370, local: false, release: '20261224T182855', ready: false },
];

async function login(servers: unknown = SERVERS) {
  const fake = (await import('../connection')) as unknown as FakeConnection;
  if (servers instanceof Error) fake.api.gatewayServers.mockRejectedValue(servers);
  else fake.api.gatewayServers.mockResolvedValue(servers);
  const { LoginScreen } = await import('./LoginScreen');
  const { useSession } = await import('../stores/session');
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><LoginScreen /></MemoryRouter>
    </QueryClientProvider>,
  );
  return { fake, useSession, view };
}

function checkbox(label: string) {
  return screen.getByRole('checkbox', { name: label }) as HTMLInputElement;
}

describe('LoginScreen', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('../connection', () => createFakeConnection());
    localStorage.clear();
  });
  afterEach(cleanup);

  test('the deck by the seat wears your sleeve', async () => {
    const { useLooks } = await import('../looks/looks');
    const { PLAIN_SLEEVES } = await import('../ui/sleeves');
    const dye = PLAIN_SLEEVES[3];
    useLooks.setState({ mine: { sleeve: dye } });
    const { view } = await login();
    const sleeves = [...view.container.querySelectorAll<HTMLElement>('[style*="--sleeve"]')].map((card) => card.style.getPropertyValue('--sleeve'));
    expect(sleeves.length).toBeGreaterThan(0);
    expect(new Set(sleeves)).toEqual(new Set([dye]));
  });

  test("lists the gateway's servers, the first ticked on a first visit, and remembers the ticks", async () => {
    await login();
    await screen.findByText('localhost:17171');
    expect(checkbox('localhost:17171').checked).toBe(true);
    expect(checkbox('ymage.matoro.cc:13370').checked).toBe(false);
    expect(screen.getByText('20261224T182855 · starting')).toBeTruthy();

    fireEvent.click(checkbox('ymage.matoro.cc:13370'));
    fireEvent.click(checkbox('localhost:17171'));
    const { pickedOn } = await import('../stores/signInBook');
    expect(pickedOn('ws://default:8787')).toEqual(['ymage']);
  });

  test("signs in to each ticked server, with that server's own name and password", async () => {
    const { useSession } = await login();
    await screen.findByText('localhost:17171');
    const signIn = vi.spyOn(useSession.getState(), 'signIn').mockResolvedValue(false);
    useSession.setState({ signIn });
    fireEvent.change(screen.getByLabelText('Player name'), { target: { value: 'alice' } });
    fireEvent.click(checkbox('ymage.matoro.cc:13370'));
    fireEvent.click(screen.getByRole('button', { name: 'Your name, sigil, flag and password on ymage.matoro.cc:13370' }));
    fireEvent.change(screen.getByLabelText('Name on this server'), { target: { value: 'al_on_ymage' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sit down' }));

    await waitFor(() => expect(signIn).toHaveBeenCalled());
    expect(signIn).toHaveBeenCalledWith('ws://default:8787', [
      { id: 'beta-local', label: 'localhost:17171', userName: 'alice', password: '' },
      { id: 'ymage', label: 'ymage.matoro.cc:13370', userName: 'al_on_ymage', password: 'secret' },
    ]);
    // the name is saved for the server; the password never is
    expect(localStorage.getItem('playmat.signInBook')).toContain('al_on_ymage');
    expect(localStorage.getItem('playmat.signInBook')).not.toContain('secret');
  });

  test('an address that is a server, not a gateway, is the one server to sit down on', async () => {
    const { RpcError } = await import('../../core/rpc/RpcClient');
    await login(new RpcError('gatewayServers', -32601, 'Unknown method: gatewayServers'));
    expect(((await screen.findByRole('checkbox', { name: 'default:8787' })) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });
});
