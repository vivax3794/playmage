/** How the host sets up each AI seat at a table: which of the server's AIs sits there, its skill and its deck. */
export interface AiSeat {
  /** the server's player type, such as COMPUTER_MAD */
  type: string;
  /** the server AI's skill, 1 to 10 */
  skill: number;
  /** a roster deck id, `MIRROR_DECK` for a copy of the host's, or null for a random pick */
  deck: string | null;
}

export const MIRROR_DECK = 'mirror';
export const SKILLS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The game AIs a server can seat at a table, in the order offered. The draft bot only drafts, so it sits out. */
const GAME_AIS = ['COMPUTER_MAD', 'COMPUTER_MONTE_CARLO'];

/** The game AIs the server lists; none means it has no AI to seat. */
export function gameAis(playerTypes: readonly string[] | undefined): string[] {
  return GAME_AIS.filter((type) => playerTypes?.includes(type));
}

/** Each AI seat's setup, the ones not set yet as the first AI at skill 4 with a random deck. */
export function aiSeatsFor(count: number, set: readonly AiSeat[], ais: readonly string[]): AiSeat[] {
  return Array.from({ length: count }, (_, index) => {
    const seat = set[index];
    const type = seat && ais.includes(seat.type) ? seat.type : ais[0] ?? 'COMPUTER_MAD';
    return { type, skill: seat?.skill ?? 4, deck: seat?.deck ?? null };
  });
}
