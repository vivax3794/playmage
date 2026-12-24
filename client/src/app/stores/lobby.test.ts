// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createFakeConnection, type FakeConnection } from '../../test/fakeConnection';
import type { ServerSession } from './session';

const server = (id: string, userName: string): ServerSession => ({
  id, label: `${id}.example`, phase: 'signedIn', userName, roomId: `${id}-room`, error: null, expired: false, signedInElsewhere: false,
});

/** each server's api on its own mocks, so a test can tell which server a call went to */
function serverApi(id: string) {
  return {
    chatFindByRoom: vi.fn(async () => `${id}-chat`),
    chatJoin: vi.fn(async () => true),
    chatSendMessage: vi.fn(async () => true),
    roomGetUsers: vi.fn(async () => [{ usersView: [{ userName: `${id}-player` }, { userName: 'someone' }] }]),
  };
}

async function load() {
  vi.resetModules();
  vi.doMock('../connection', () => createFakeConnection());
  vi.doMock('./toasts', () => ({ notify: vi.fn() }));
  vi.doMock('./attention', () => ({ attention: vi.fn() }));
  const fake = (await import('../connection')) as unknown as FakeConnection;
  const apis: Record<string, ReturnType<typeof serverApi>> = { beta: serverApi('beta'), ymage: serverApi('ymage') };
  fake.apiOn.mockImplementation(((id: string) => apis[id]) as never);
  const lobby = await import('./lobby');
  const { useSession } = await import('./session');
  const { notify } = await import('./toasts');
  return { ...lobby, useSession, fake, apis, notify: notify as ReturnType<typeof vi.fn> };
}

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

let messageId = 0;
function say(fake: FakeConnection, from: string, chatId: string, text: string, messageType = 'TALK') {
  fake.rpc.emit({ method: 'CHATMESSAGE', objectId: chatId, messageId: ++messageId, server: chatId.split('-')[0], data: { username: from, message: text, messageType } } as never);
}

beforeEach(() => {
  localStorage.clear();
});

describe('lobby', () => {
  test("joins each server's main room chat under the name used there, and lists who is online on each", async () => {
    const { useLobby, useSession, apis, totalOnline } = await load();
    useSession.setState({ phase: 'signedIn', servers: [server('beta', 'alice'), server('ymage', 'al')], loginCount: 1 });
    await flush();

    expect(apis.beta.chatJoin).toHaveBeenCalledWith('beta-chat', 'alice');
    expect(apis.ymage.chatJoin).toHaveBeenCalledWith('ymage-chat', 'al');
    expect(useLobby.getState().rooms.beta).toMatchObject({ chatId: 'beta-chat', users: [{ userName: 'beta-player' }, { userName: 'someone' }] });
    expect(useLobby.getState().rooms.ymage.chatId).toBe('ymage-chat');
    expect(totalOnline(useLobby.getState())).toBe(4);
  });

  test('a message lands in its own server\'s room, and counts as unread there until that room is shown', async () => {
    const { useLobby, useSession, fake, shownRoom, totalUnread } = await load();
    useSession.setState({ phase: 'signedIn', servers: [server('beta', 'alice'), server('ymage', 'al')], loginCount: 1 });
    await flush();
    useLobby.getState().setOpen(true, 'chat');

    say(fake, 'bob', 'ymage-chat', 'hi from ymage');
    say(fake, 'carol', 'beta-chat', 'hi from beta');
    expect(useLobby.getState().rooms.ymage.messages.map((entry) => entry.message.message)).toEqual(['hi from ymage']);
    expect(useLobby.getState().rooms.beta.unread).toBe(0);
    expect(useLobby.getState().rooms.ymage.unread).toBe(1);
    expect(totalUnread(useLobby.getState())).toBe(1);

    useLobby.getState().showServer('ymage');
    expect(shownRoom(useLobby.getState()).messages).toHaveLength(1);
    expect(totalUnread(useLobby.getState())).toBe(0);
  });

  test('two rooms on one chat (one server listed twice) each keep the copy their own connection got', async () => {
    const { useLobby, useSession, fake, apis } = await load();
    apis.ymage.chatFindByRoom.mockResolvedValue('beta-chat');
    useSession.setState({ phase: 'signedIn', servers: [server('beta', 'alice'), server('ymage', 'al')], loginCount: 1 });
    await flush();

    fake.rpc.emit({ method: 'CHATMESSAGE', objectId: 'beta-chat', messageId: ++messageId, server: 'beta', data: { username: 'bob', message: 'once', messageType: 'TALK' } } as never);
    fake.rpc.emit({ method: 'CHATMESSAGE', objectId: 'beta-chat', messageId: ++messageId, server: 'ymage', data: { username: 'bob', message: 'once', messageType: 'TALK' } } as never);
    expect(useLobby.getState().rooms.beta.messages).toHaveLength(1);
    expect(useLobby.getState().rooms.ymage.messages).toHaveLength(1);
  });

  test('sends in the shown room, under the name used on its server', async () => {
    const { useLobby, useSession, apis } = await load();
    useSession.setState({ phase: 'signedIn', servers: [server('beta', 'alice'), server('ymage', 'al')], loginCount: 1 });
    await flush();

    useLobby.getState().showServer('ymage');
    await useLobby.getState().send(' hello ');
    expect(apis.ymage.chatSendMessage).toHaveBeenCalledWith('ymage-chat', 'al', 'hello');
    expect(apis.beta.chatSendMessage).not.toHaveBeenCalled();
  });

  test("a whisper names its server when there are several, and Reply answers on that server", async () => {
    const { useLobby, useSession, fake, notify, shownServer } = await load();
    useSession.setState({ phase: 'signedIn', servers: [server('beta', 'alice'), server('ymage', 'al')], loginCount: 1 });
    await flush();

    say(fake, 'bob', 'ymage-chat', 'psst', 'WHISPER_FROM');
    const [title, , , action] = notify.mock.calls.at(-1)!;
    expect(title).toBe('Whisper from bob on ymage.example');
    action.run();
    expect(useLobby.getState()).toMatchObject({ open: true, tab: 'chat', draft: '/w bob ' });
    expect(shownServer(useLobby.getState())).toBe('ymage');
  });

  test('a server signed out of leaves the lobby, and the drawer falls back to another', async () => {
    const { useLobby, useSession, shownServer } = await load();
    useSession.setState({ phase: 'signedIn', servers: [server('beta', 'alice'), server('ymage', 'al')], loginCount: 1 });
    await flush();
    useLobby.getState().showServer('beta');

    useSession.setState({ servers: [{ ...server('beta', 'alice'), phase: 'signedOut', roomId: null }, server('ymage', 'al')] });
    expect(Object.keys(useLobby.getState().rooms)).toEqual(['ymage']);
    expect(shownServer(useLobby.getState())).toBe('ymage');

    useSession.setState({ phase: 'signedOut', servers: [] });
    expect(useLobby.getState().rooms).toEqual({});
  });
});
