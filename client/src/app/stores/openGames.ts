import { forgetGame, forgetOwner, gamesToRestore, ownerKey, rememberedGame, rememberGame, type OpenGameRecord, type OpenGamesBook } from '../../core/game/openGames';
import { readJson, writeJson } from './persist';

/**
 * Open games per server and player, kept in local storage so a reload can rejoin them (see core/game/openGames). A
 * server is named by its key (session's serverKey).
 */
const KEY = 'playmat.openGames';

function read(): OpenGamesBook {
  const book = readJson<unknown>(KEY, {});
  return book && typeof book === 'object' && !Array.isArray(book) ? book as OpenGamesBook : {};
}

export function rememberOpenGame(serverKey: string, userName: string, record: OpenGameRecord): void {
  if (!userName) return;
  writeJson(KEY, rememberGame(read(), ownerKey(serverKey, userName), record));
}

export function openGameRecord(serverKey: string, userName: string, gameId: string): OpenGameRecord | null {
  return userName ? rememberedGame(read(), ownerKey(serverKey, userName), gameId) : null;
}

export function forgetOpenGame(serverKey: string, userName: string, gameId: string): void {
  const book = read();
  const next = forgetGame(book, ownerKey(serverKey, userName), gameId);
  if (next !== book) writeJson(KEY, next);
}

export function forgetOpenGames(serverKey: string, userName: string): void {
  const book = read();
  const next = forgetOwner(book, ownerKey(serverKey, userName));
  if (next !== book) writeJson(KEY, next);
}

export function openGamesToRestore(serverKey: string, userName: string): OpenGameRecord[] {
  return gamesToRestore(read(), ownerKey(serverKey, userName), Date.now());
}
