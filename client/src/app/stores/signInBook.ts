import { create } from 'zustand';
import { readJson, writeJson } from './persist';

/** What one server shows of you instead of the name, sigil and flag used everywhere; unset parts follow those. */
export interface ServerLook {
  userName?: string;
  avatarId?: number;
  flag?: string;
}

interface GatewayPage {
  /** the servers ticked last time, by id; unset until the first tick */
  picked?: string[];
  looks: Record<string, ServerLook>;
}

interface SavedBook {
  /** the name used on every server without one of its own */
  userName: string;
  /** by gateway address */
  gateways: Record<string, GatewayPage>;
}

interface SignInBookState extends SavedBook {
  setUserName(userName: string): void;
  setPicked(gatewayUrl: string, picked: string[]): void;
  /** an empty or undefined part goes back to following the global one */
  setLook(gatewayUrl: string, serverId: string, patch: ServerLook): void;
}

const KEY = 'playmat.signInBook';
/** the single-server sign-in's record, whose name starts the book */
const OLD_LOGIN_KEY = 'playmat.login';

function load(): SavedBook {
  const saved = readJson<SavedBook | null>(KEY, null);
  if (saved) return { userName: saved.userName ?? '', gateways: saved.gateways ?? {} };
  return { userName: readJson<{ userName?: string } | null>(OLD_LOGIN_KEY, null)?.userName ?? '', gateways: {} };
}

function page(book: SavedBook, gatewayUrl: string): GatewayPage {
  return book.gateways[gatewayUrl] ?? { looks: {} };
}

function cleaned(look: ServerLook): ServerLook {
  const next: ServerLook = {};
  if (look.userName?.trim()) next.userName = look.userName.trim();
  if (look.avatarId !== undefined) next.avatarId = look.avatarId;
  if (look.flag) next.flag = look.flag;
  return next;
}

export const useSignInBook = create<SignInBookState>((set, get) => {
  const save = (book: SavedBook) => {
    writeJson<SavedBook>(KEY, { userName: book.userName, gateways: book.gateways });
    set(book);
  };
  return {
    ...load(),

    setUserName(userName) {
      save({ ...get(), userName });
    },

    setPicked(gatewayUrl, picked) {
      const book = get();
      save({ ...book, gateways: { ...book.gateways, [gatewayUrl]: { ...page(book, gatewayUrl), picked } } });
    },

    setLook(gatewayUrl, serverId, patch) {
      const book = get();
      const current = page(book, gatewayUrl);
      const look = cleaned({ ...current.looks[serverId], ...patch });
      const looks = { ...current.looks };
      if (Object.keys(look).length) looks[serverId] = look;
      else delete looks[serverId];
      save({ ...book, gateways: { ...book.gateways, [gatewayUrl]: { ...current, looks } } });
    },
  };
});

/** The servers ticked last time on this gateway, or null before the first tick. */
export function pickedOn(gatewayUrl: string): string[] | null {
  return useSignInBook.getState().gateways[gatewayUrl]?.picked ?? null;
}

/** This server's own name, sigil and flag, as far as it has them. */
export function lookOn(gatewayUrl: string, serverId: string): ServerLook {
  return useSignInBook.getState().gateways[gatewayUrl]?.looks[serverId] ?? {};
}
