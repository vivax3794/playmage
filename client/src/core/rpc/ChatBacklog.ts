import type { ChatMessage } from '../../protocol/generated/views';
import type { EventBus } from './EventBus';
import type { ServerEvent } from './RpcClient';

export interface BackloggedLine {
  message: ChatMessage;
  event: ServerEvent<'CHATMESSAGE'>;
}

const DEFAULT_LIMIT = 500;

/**
 * The latest chat lines of every chat this session is in, kept from app start. XMage seats players in a game's chat
 * itself and sends its first lines (mulligans, the die roll) before the client knows that chat's id, so the game log
 * reads them from here once it does.
 */
export class ChatBacklog {
  private readonly lines: BackloggedLine[] = [];

  constructor(events: EventBus, private readonly limit = DEFAULT_LIMIT) {
    events.on('CHATMESSAGE', (message, event) => {
      this.lines.push({ message, event });
      if (this.lines.length > this.limit) this.lines.shift();
    });
  }

  of(chatId: string): BackloggedLine[] {
    return this.lines.filter((line) => line.event.objectId === chatId);
  }
}
