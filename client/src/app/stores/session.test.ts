// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFakeConnection, type FakeConnection } from '../../test/fakeConnection';
import type { ServerSignIn } from './session';

const GATEWAY = 'ws://gateway:8787';

/** The address itself: a server reached directly, or the gateway's first listed one. */
const direct = (userName: string, password = ''): ServerSignIn => ({ id: '', label: 'gateway:8787', userName, password });
const on = (id: string, userName: string, password = ''): ServerSignIn => ({ id, label: `${id}.example:17171`, userName, password });

async function load() {
  const { useSession } = await import('./session');
  return { useSession, fake: (await import('../connection')) as unknown as FakeConnection };
}

function tokens() {
  return JSON.parse(localStorage.getItem('playmat.restoreTokens') ?? '{}');
}

function signedInSaved() {
  return JSON.parse(localStorage.getItem('playmat.signedIn') ?? 'null');
}

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

// the store wires itself to the connection at import: every test gets a fresh store on a fresh fake connection
function freshModules() {
  vi.resetModules();
  vi.doMock('../connection', () => createFakeConnection());
}

beforeEach(() => {
  freshModules();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('session store', () => {
  test('signs in, remembers the sign-in and the restore token', async () => {
    const { useSession, fake } = await load();
    expect(await useSession.getState().signIn(GATEWAY, [direct('alice')])).toBe(true);

    expect(fake.rpc.connect).toHaveBeenCalledWith(GATEWAY);
    expect(fake.api.connectUser).toHaveBeenCalledWith('alice', '', '');
    expect(useSession.getState()).toMatchObject({ phase: 'signedIn', roomId: 'room-1', userName: 'alice', playingOn: '', serverKey: GATEWAY, error: null });
    expect(tokens()).toEqual({ [GATEWAY]: { userName: 'alice', token: 'token-1' } });
    expect(signedInSaved()).toEqual({ serverUrl: GATEWAY, servers: [{ id: '', label: 'gateway:8787', userName: 'alice', passwordless: true }], playingOn: '' });
  });

  test('goes on as the account name the server spells, whatever case was typed', async () => {
    localStorage.setItem('playmat.restoreTokens', JSON.stringify({ [GATEWAY]: { userName: 'Alice', token: 'old' } }));
    const { useSession, fake } = await load();
    fake.api.sessionUserName.mockResolvedValueOnce('Alice');
    expect(await useSession.getState().signIn(GATEWAY, [direct('alice', 'pw')])).toBe(true);

    expect(fake.api.connectUser).toHaveBeenCalledWith('alice', 'pw', 'old');
    expect(useSession.getState().userName).toBe('Alice');
    expect(tokens()[GATEWAY]).toEqual({ userName: 'Alice', token: 'token-1' });
  });

  test("sends a server's restore token only to that server, for the same player", async () => {
    localStorage.setItem('playmat.restoreTokens', JSON.stringify({ [`${GATEWAY}#beta`]: { userName: 'alice', token: 'old' } }));
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [on('ymage', 'alice')]);
    expect(fake.api.connectUser).toHaveBeenLastCalledWith('alice', '', '');

    await useSession.getState().signOut(true);
    await useSession.getState().signIn(GATEWAY, [on('beta', 'bob')]);
    expect(fake.api.connectUser).toHaveBeenLastCalledWith('bob', '', '');
  });

  test('a refused login stays signed out with an explanation', async () => {
    const { useSession, fake } = await load();
    fake.api.connectUser.mockResolvedValueOnce(false);
    expect(await useSession.getState().signIn(GATEWAY, [direct('alice', 'bad')])).toBe(false);
    expect(useSession.getState().phase).toBe('signedOut');
    expect(useSession.getState().error).toMatch(/refused/);
    expect(tokens()).toEqual({});
  });

  test("a gateway that can't be reached says so", async () => {
    const { useSession, fake } = await load();
    const { ConnectionError } = await import('../../core/rpc/RpcClient');
    fake.rpc.connect.mockRejectedValueOnce(new ConnectionError('Could not reach the server'));
    expect(await useSession.getState().signIn(GATEWAY, [on('beta', 'alice')])).toBe(false);
    expect(useSession.getState()).toMatchObject({ phase: 'signedOut', error: expect.stringMatching(/Can't reach/) });
  });

  test('a server without restore tokens still signs in', async () => {
    const { useSession, fake } = await load();
    fake.api.sessionGetRestoreToken.mockRejectedValueOnce(new Error('unknown method'));
    expect(await useSession.getState().signIn(GATEWAY, [direct('alice')])).toBe(true);
    expect(tokens()).toEqual({});
  });

  describe('several servers', () => {
    test('signs in to each through its own api, and plays on the first that lets us in', async () => {
      const { useSession, fake } = await load();
      fake.api.connectUser.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      expect(await useSession.getState().signIn(GATEWAY, [on('beta', 'alice', 'pw'), on('ymage', 'al')])).toBe(true);

      expect(fake.apiOn).toHaveBeenCalledWith('beta');
      expect(fake.apiOn).toHaveBeenCalledWith('ymage');
      expect(fake.playingOn()).toBe('ymage');
      expect(useSession.getState()).toMatchObject({ phase: 'signedIn', playingOn: 'ymage', userName: 'al', serverKey: `${GATEWAY}#ymage`, error: null });
      expect(useSession.getState().servers.map((server) => [server.id, server.phase, server.error])).toEqual([
        ['beta', 'signedOut', expect.stringMatching(/refused/)],
        ['ymage', 'signedIn', null],
      ]);
      expect(signedInSaved().servers.map((server: { id: string }) => server.id)).toEqual(['ymage']);
      expect(Object.keys(tokens())).toEqual([`${GATEWAY}#ymage`]);
    });

    test('each refusal stays on its own row', async () => {
      const { useSession, fake } = await load();
      fake.api.connectUser.mockResolvedValue(false);
      expect(await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'alice')])).toBe(false);
      expect(useSession.getState()).toMatchObject({ phase: 'signedOut', error: null });
      expect(useSession.getState().servers.every((server) => server.error?.includes('refused'))).toBe(true);
    });

    test('plays on another server, and remembers it for the next sign-in', async () => {
      const { useSession, fake } = await load();
      fake.api.serverGetMainRoomId.mockResolvedValueOnce('beta-room').mockResolvedValueOnce('ymage-room');
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
      expect(useSession.getState()).toMatchObject({ playingOn: 'beta', roomId: 'beta-room' });

      useSession.getState().playOn('ymage');
      expect(useSession.getState()).toMatchObject({ playingOn: 'ymage', userName: 'al', roomId: 'ymage-room', serverKey: `${GATEWAY}#ymage` });
      expect(fake.playingOn()).toBe('ymage');
      expect(signedInSaved().playingOn).toBe('ymage');

      await useSession.getState().signOut(true);
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
      expect(useSession.getState().playingOn).toBe('ymage');
    });

    test('a server that restarts leaves the others signed in, and the app moves on to one of them', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
      fake.rpc.loseSession('roomJoinTable', 'beta');

      expect(useSession.getState()).toMatchObject({ phase: 'signedIn', playingOn: 'ymage', expired: false });
      expect(useSession.getState().servers.find((server) => server.id === 'beta')).toMatchObject({ phase: 'signedOut', expired: true });
      expect(Object.keys(tokens())).toEqual([`${GATEWAY}#ymage`]);
      expect(signedInSaved().servers.map((server: { id: string }) => server.id)).toEqual(['ymage']);
    });

    test("the gateway's word that a server closed signs back in to that one only", async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice', 'pw'), on('ymage', 'al')]);
      fake.apiOn.mockClear();
      fake.api.connectUser.mockClear();

      fake.rpc.closeServer('beta');
      await vi.waitFor(() => expect(useSession.getState().loginCount).toBe(2));
      expect(fake.apiOn.mock.calls.map(([server]) => server)).toEqual(['beta']);
      expect(fake.api.connectUser).toHaveBeenCalledWith('alice', 'pw', 'token-1');
    });

    test('waits for a server the gateway is still bringing up', async () => {
      vi.useFakeTimers();
      const { useSession, fake } = await load();
      // the store's own copy of the module: the test's modules were reset
      const { RpcError } = await import('../../core/rpc/RpcClient');
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice')]);
      fake.api.connectUser.mockRejectedValueOnce(new RpcError('connectUser', -32000, 'beta.example:17171 is still starting. Try again in a moment.'));

      fake.rpc.closeServer('beta');
      await flush();
      expect(useSession.getState().loginCount).toBe(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(useSession.getState()).toMatchObject({ phase: 'signedIn', loginCount: 2 });
    });

    test('a server closed by another sign-in steps aside there, and nowhere else', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
      fake.api.connectUser.mockClear();

      fake.rpc.closeServer('beta', 4001);
      await flush();
      expect(fake.api.connectUser).not.toHaveBeenCalled();
      expect(useSession.getState()).toMatchObject({ phase: 'signedIn', playingOn: 'ymage', signedInElsewhere: false });
      expect(useSession.getState().servers.find((server) => server.id === 'beta')).toMatchObject({ phase: 'signedOut', signedInElsewhere: true });
    });

    test('a reconnect signs back in to every server', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
      fake.apiOn.mockClear();
      fake.rpc.setStatus('reconnecting');
      fake.rpc.setStatus('open');
      await vi.waitFor(() => expect(useSession.getState().loginCount).toBe(3));
      expect(new Set(fake.apiOn.mock.calls.map(([server]) => server))).toEqual(new Set(['beta', 'ymage']));
    });

    test('signing out tells every server, and its closing connections sign nothing back in', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
      fake.api.disconnectSession.mockImplementation(async () => fake.rpc.closeServer('beta'));
      fake.api.connectUser.mockClear();

      await useSession.getState().signOut();
      await flush();
      expect(fake.api.disconnectSession).toHaveBeenCalledTimes(2);
      expect(fake.api.connectUser).not.toHaveBeenCalled();
      expect(useSession.getState()).toMatchObject({ phase: 'signedOut', servers: [] });
      expect(tokens()).toEqual({});
    });
  });

  test('a reconnect logs back in with the password and the newest restore token', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice', 'secret')]);
    fake.api.sessionGetRestoreToken.mockResolvedValueOnce('token-2');

    fake.rpc.setStatus('reconnecting');
    expect(useSession.getState()).toMatchObject({ phase: 'signedIn', connection: 'reconnecting' });
    fake.rpc.setStatus('open');
    await flush();

    expect(fake.api.connectUser).toHaveBeenLastCalledWith('alice', 'secret', 'token-1');
    await vi.waitFor(() => expect(useSession.getState().loginCount).toBe(2));
    expect(useSession.getState()).toMatchObject({ phase: 'signedIn', roomId: 'room-1', expired: false });
    expect(tokens()[GATEWAY]).toMatchObject({ token: 'token-2' });
  });

  test('preferences go to every server after every login, the silent one after a dropped connection too', async () => {
    const { useSession, fake } = await load();
    const { useSignInBook } = await import('./signInBook');
    await import('./settings');
    useSignInBook.getState().setLook(GATEWAY, 'ymage', { avatarId: 20, flag: 'de' });
    await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
    await vi.waitFor(() => expect(fake.api.connectSetUserData).toHaveBeenCalledTimes(2));
    const sent = fake.api.connectSetUserData.mock.calls.map(([, userData]) => [userData.avatarId, userData.flagName]);
    expect(sent).toEqual([[10, 'world.png'], [20, 'de.png']]);

    // the server forgets them with the old session: without them it skips the beginning of combat (Greasefang)
    fake.rpc.setStatus('reconnecting');
    fake.rpc.setStatus('open');
    await vi.waitFor(() => expect(fake.api.connectSetUserData.mock.calls.length).toBeGreaterThanOrEqual(4));
    const userData = fake.api.connectSetUserData.mock.lastCall?.[1] as { userSkipPrioritySteps: { yourTurn: { beforeCombat: boolean } } };
    expect(userData.userSkipPrioritySteps.yourTurn.beforeCombat).toBe(true);
  });

  test('a reconnect to a restarted server sends the player to sign in again', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    // a new server: a new main room
    fake.api.serverGetMainRoomId.mockResolvedValueOnce('room-2');
    fake.rpc.setStatus('reconnecting');
    fake.rpc.setStatus('open');
    await vi.waitFor(() => expect(useSession.getState().phase).toBe('signedOut'));
    expect(useSession.getState()).toMatchObject({ roomId: null, error: null, expired: true });
    expect(tokens()).toEqual({});
    // the sign-in screen stays put instead of signing back in silently
    expect(signedInSaved().servers).toEqual([]);
  });

  test('a reconnect the restarted server refuses (an account without its password) signs out the same way', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    fake.api.connectUser.mockResolvedValueOnce(false);
    fake.rpc.setStatus('reconnecting');
    fake.rpc.setStatus('open');
    await vi.waitFor(() => expect(useSession.getState().expired).toBe(true));
    expect(useSession.getState().phase).toBe('signedOut');
    expect(fake.api.serverGetMainRoomId).toHaveBeenCalledTimes(1);
  });

  test('a call the server turns away for want of a session signs out', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    fake.rpc.loseSession('roomCreateTable');
    expect(useSession.getState()).toMatchObject({ phase: 'signedOut', expired: true });
  });

  test('signing in again clears the restart notice', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    fake.rpc.loseSession('roomCreateTable');
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    expect(useSession.getState()).toMatchObject({ phase: 'signedIn', expired: false });
    expect(fake.api.connectUser).toHaveBeenCalledTimes(2);
  });

  test('a failed reconnect login signs the player out', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    fake.api.connectUser.mockRejectedValueOnce(new Error('session expired'));
    fake.rpc.setStatus('reconnecting');
    fake.rpc.setStatus('open');
    await vi.waitFor(() => expect(useSession.getState().phase).toBe('signedOut'));
    expect(useSession.getState().error).toBe('session expired');
  });

  test('a closed connection signs out with a message', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    fake.rpc.setStatus('closed');
    expect(useSession.getState()).toMatchObject({ phase: 'signedOut', roomId: null, error: 'The connection to the server was lost.' });
  });

  test('signing out for good forgets the restore token; keeping games keeps it', async () => {
    const { useSession, fake } = await load();
    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    await useSession.getState().signOut(true);
    expect(fake.api.disconnectSession).toHaveBeenCalledWith(true);
    expect(tokens()[GATEWAY]).toMatchObject({ token: 'token-1' });

    await useSession.getState().signIn(GATEWAY, [direct('alice')]);
    await useSession.getState().signOut();
    expect(fake.api.disconnectSession).toHaveBeenLastCalledWith(false);
    expect(tokens()).toEqual({});
    expect(signedInSaved()).toMatchObject({ serverUrl: GATEWAY, servers: [] });
    expect(useSession.getState()).toMatchObject({ phase: 'signedOut', roomId: null, error: null });
  });

  test('resume signs back in to the servers that need no password or still hold the player, and no others', async () => {
    localStorage.setItem('playmat.signedIn', JSON.stringify({
      serverUrl: GATEWAY,
      servers: [
        { id: 'beta', label: 'beta', userName: 'alice', passwordless: true },
        { id: 'xdhs', label: 'xdhs', userName: 'alice', passwordless: false },
        { id: 'ymage', label: 'ymage', userName: 'al', passwordless: false },
      ],
    }));
    localStorage.setItem('playmat.restoreTokens', JSON.stringify({ [`${GATEWAY}#ymage`]: { userName: 'al', token: 'held' } }));
    let loaded = await load();
    expect(loaded.useSession.getState().serverUrl).toBe(GATEWAY);
    expect(await loaded.useSession.getState().resume()).toBe(true);
    expect(loaded.useSession.getState().servers.map((server) => server.id)).toEqual(['beta', 'ymage']);
    expect(loaded.fake.api.connectUser).toHaveBeenCalledWith('al', '', 'held');

    freshModules();
    localStorage.setItem('playmat.signedIn', JSON.stringify({ serverUrl: GATEWAY, servers: [{ id: 'xdhs', label: 'xdhs', userName: 'alice', passwordless: false }] }));
    loaded = await load();
    expect(await loaded.useSession.getState().resume()).toBe(false);
    expect(loaded.fake.api.connectUser).not.toHaveBeenCalled();
  });

  test('a failed resume does not show an error on the sign-in screen', async () => {
    localStorage.setItem('playmat.signedIn', JSON.stringify({ serverUrl: GATEWAY, servers: [{ id: '', label: 'x', userName: 'alice', passwordless: true }] }));
    const { useSession, fake } = await load();
    fake.api.connectUser.mockResolvedValueOnce(false);
    expect(await useSession.getState().resume()).toBe(false);
    expect(useSession.getState().error).toBeNull();
  });

  describe('signed in somewhere else', () => {
    test('steps aside without signing back in, so two tabs cannot keep taking the session from each other', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [direct('alice', 'secret')]);
      fake.rpc.signInElsewhere();

      expect(useSession.getState()).toMatchObject({ phase: 'signedOut', roomId: null, signedInElsewhere: true, expired: false, error: null });
      // the sign-in screen's resume, and a reconnect, both stay put
      expect(await useSession.getState().resume()).toBe(false);
      fake.rpc.setStatus('reconnecting');
      fake.rpc.setStatus('open');
      await flush();
      expect(fake.api.connectUser).toHaveBeenCalledTimes(1);
      expect(useSession.getState().phase).toBe('signedOut');
      // nothing is forgotten: the session comes back here with it
      expect(tokens()[GATEWAY]).toMatchObject({ token: 'token-1' });
    });

    test('use here takes the session back with the password typed in this tab', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [direct('alice', 'secret')]);
      fake.rpc.signInElsewhere();

      expect(await useSession.getState().takeBack()).toBe(true);
      expect(fake.api.connectUser).toHaveBeenLastCalledWith('alice', 'secret', 'token-1');
      expect(useSession.getState()).toMatchObject({ phase: 'signedIn', signedInElsewhere: false, loginCount: 2 });
    });

    test('on the last server left, the sign-in screen offers to take it back', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [on('beta', 'alice'), on('ymage', 'al')]);
      fake.rpc.signInElsewhereOn('beta');
      expect(useSession.getState().signedInElsewhere).toBe(false);
      fake.rpc.signInElsewhereOn('ymage');
      expect(useSession.getState()).toMatchObject({ phase: 'signedOut', signedInElsewhere: true });

      fake.api.connectUser.mockClear();
      expect(await useSession.getState().takeBack()).toBe(true);
      expect(fake.api.connectUser).toHaveBeenCalledTimes(2);
      expect(useSession.getState().servers.map((server) => server.phase)).toEqual(['signedIn', 'signedIn']);
    });

    test('signing in, or out, clears it', async () => {
      const { useSession, fake } = await load();
      await useSession.getState().signIn(GATEWAY, [direct('alice')]);
      fake.rpc.signInElsewhere();
      await useSession.getState().signIn(GATEWAY, [direct('alice')]);
      expect(useSession.getState().signedInElsewhere).toBe(false);

      fake.rpc.signInElsewhere();
      await useSession.getState().signOut();
      expect(useSession.getState().signedInElsewhere).toBe(false);
    });
  });
});
