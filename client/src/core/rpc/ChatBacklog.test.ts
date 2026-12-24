import { describe, expect, test } from 'vitest';
import { ChatBacklog } from './ChatBacklog';
import { EventBus } from './EventBus';
import type { ServerEvent } from './RpcClient';

function bus() {
  let emit: (event: ServerEvent) => void = () => undefined;
  const events = new EventBus({
    onEvent: (listener) => {
      emit = listener;
      return () => undefined;
    },
    onSessionStart: () => () => undefined,
    onStatus: () => () => undefined,
  });
  const say = (chatId: string, messageId: number) => emit({ method: 'CHATMESSAGE', objectId: chatId, messageId, data: { message: `line ${messageId}` } } as never);
  return { events, say };
}

describe('ChatBacklog', () => {
  test("keeps each chat's lines in order, and only the latest ones", () => {
    const { events, say } = bus();
    const backlog = new ChatBacklog(events, 3);
    say('game', 1);
    say('lobby', 2);
    say('game', 3);
    say('game', 4);
    say('game', 5);
    expect(backlog.of('game').map((line) => line.message.message)).toEqual(['line 3', 'line 4', 'line 5']);
    expect(backlog.of('lobby')).toEqual([]);
  });
});
