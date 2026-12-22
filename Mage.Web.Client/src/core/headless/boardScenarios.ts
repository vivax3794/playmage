/**
 * Boards to look at, set up on a real server and saved as the server sent them (`boardScenarios.live.test.ts` plays
 * them; `/dev/capture?id=<id>` draws each saved step). Each scenario starts at the player's first main phase with
 * an empty board: the practice tools add its cards, then its steps play.
 */

export type ScenarioStep =
  /** the practice tools: cards onto the player's battlefield or into their hand */
  | { add: 'BATTLEFIELD' | 'HAND'; card: string; amount?: number }
  /** cast a card from hand; `targets` names what to choose when asked, in order */
  | { cast: string; targets?: string[] }
  /** activate an ability of a permanent, picked by a piece of its text */
  | { activate: string; ability: string; targets?: string[] }
  /** pass priority: the top of the stack resolves (`'all'`: until the stack is empty) */
  | { resolve: true | 'all' }
  /**
   * pass until the player's next turn, at its first main phase (`'stack'`: stop there with what went on the stack as it
   * began, a Saga's chapter)
   */
  | { nextTurn: true | 'stack' }
  /** save the board as it is now, under this label */
  | { capture: string };

export interface BoardScenario {
  id: string;
  title: string;
  /**
   * The player's deck, for printings the practice tools can't give (they add a card's default printing): amount,
   * name, set code and collector number. Lands nobody casts anything with otherwise.
   */
  deck?: [number, string, string, string][];
  steps: ScenarioStep[];
}

const lands = (card: string, amount: number): ScenarioStep => ({ add: 'BATTLEFIELD', card, amount });

export const BOARD_SCENARIOS: BoardScenario[] = [
  {
    id: 'planeswalker',
    title: 'A planeswalker, and its ability on the stack',
    steps: [
      { add: 'BATTLEFIELD', card: 'Garruk Wildspeaker' },
      lands('Forest', 2),
      { capture: 'On the battlefield' },
      { activate: 'Garruk Wildspeaker', ability: 'Beast' },
      { capture: 'Its ability on the stack' },
      { resolve: true },
      { capture: 'Resolved: one loyalty less, a Beast token' },
    ],
  },
  {
    id: 'granted-loyalty',
    title: 'A planeswalker given loyalty abilities (Ichormoon Gauntlet)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Ichormoon Gauntlet' },
      { add: 'BATTLEFIELD', card: 'Garruk Wildspeaker' },
      { capture: 'Garruk with Proliferate and the extra turn' },
      { activate: 'Garruk Wildspeaker', ability: 'Proliferate' },
      { capture: 'A granted ability on the stack' },
      { resolve: true },
      { capture: 'Resolved' },
    ],
  },
  {
    id: 'battle',
    title: 'A battle, and its trigger on the stack',
    steps: [
      lands('Forest', 4),
      { add: 'HAND', card: 'Invasion of Zendikar' },
      { cast: 'Invasion of Zendikar' },
      { capture: 'Cast: on the stack' },
      { resolve: true },
      { capture: 'On the battlefield, its trigger on the stack' },
      { resolve: true },
      { capture: 'Resolved' },
    ],
  },
  {
    id: 'saga',
    title: 'A Saga, and its chapter on the stack',
    steps: [
      lands('Plains', 3),
      { add: 'HAND', card: 'History of Benalia' },
      { cast: 'History of Benalia' },
      { resolve: true },
      { capture: 'Chapter I on the stack' },
      { resolve: true },
      { capture: 'Chapter I resolved: a Knight token' },
      { nextTurn: 'stack' },
      { capture: 'Chapter II on the stack' },
      { resolve: true },
      { capture: 'Chapter II resolved: two Knight tokens' },
      { nextTurn: 'stack' },
      { capture: 'Chapter III on the stack, the last' },
    ],
  },
  {
    id: 'saga-creatures',
    title: 'Saga creatures (Final Fantasy summons)',
    steps: [
      // put onto the battlefield, a Saga gets its lore counter but no chapter: cast, it gets both
      { add: 'BATTLEFIELD', card: 'Summon: Shiva' },
      { add: 'BATTLEFIELD', card: 'Summon: Bahamut' },
      lands('Plains', 8),
      { add: 'HAND', card: 'Summon: Knights of Round' },
      { cast: 'Summon: Knights of Round' },
      { resolve: true },
      { capture: 'Three summons, a chapter on the stack' },
      { resolve: 'all' },
      { capture: 'Chapter I resolved: three Knight tokens' },
    ],
  },
  {
    id: 'transformed-saga',
    title: 'A creature that turns into a Saga creature (Dion // Bahamut, Warden of Light)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Dion, Bahamut\'s Dominant' },
      lands('Plains', 6),
      { capture: 'Dion' },
      { nextTurn: true },
      { activate: 'Dion, Bahamut\'s Dominant', ability: 'transformed' },
      { resolve: true },
      { capture: 'Bahamut, Warden of Light, its chapter on the stack' },
      { resolve: true },
      { capture: 'Chapter I resolved' },
    ],
  },
  {
    id: 'animated',
    title: 'An artifact, a land and an equipment turned into creatures',
    steps: [
      { add: 'BATTLEFIELD', card: 'Mutavault' },
      { add: 'BATTLEFIELD', card: 'Smuggler\'s Copter' },
      { add: 'BATTLEFIELD', card: 'Grizzly Bears' },
      { add: 'BATTLEFIELD', card: 'Darksteel Citadel' },
      lands('Island', 3),
      { add: 'HAND', card: 'Ensoul Artifact' },
      { capture: 'Before' },
      { activate: 'Mutavault', ability: 'becomes' },
      { resolve: true },
      { activate: 'Smuggler\'s Copter', ability: 'Crew', targets: ['Grizzly Bears'] },
      { resolve: true },
      { cast: 'Ensoul Artifact', targets: ['Darksteel Citadel'] },
      { resolve: true },
      { capture: 'Mutavault, the Copter and the Citadel as creatures' },
    ],
  },
  {
    id: 'full-art',
    title: 'Full-art printings (Secret Lair Kozilek\'s Command, a full-art Plains)',
    deck: [[20, 'Kozilek\'s Command', 'SLP', '52'], [20, 'Plains', 'SLD', '1088']],
    steps: [
      { capture: 'In hand' },
      { cast: 'Plains' },
      lands('Wastes', 4),
      { capture: 'A full-art Plains on the battlefield' },
      { cast: 'Kozilek\'s Command' },
      { capture: 'On the stack' },
    ],
  },
  {
    id: 'textless',
    title: 'Textless printings (Secret Lair Professional Face-Breaker, Player Rewards Burst Lightning)',
    deck: [[20, 'Professional Face-Breaker', 'SLD', '1706'], [20, 'Burst Lightning', 'P10', '8']],
    steps: [
      { capture: 'In hand' },
      lands('Mountain', 4),
      { cast: 'Professional Face-Breaker' },
      { resolve: true },
      { capture: 'Face-Breaker on the battlefield, as printed' },
      { cast: 'Burst Lightning' },
      { capture: 'Burst Lightning on the stack' },
    ],
  },
  {
    id: 'changed-dfc',
    title: 'A double-faced card changed from its printing (Delver of Secrets under Glorious Anthem)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Delver of Secrets' },
      { add: 'BATTLEFIELD', card: 'Glorious Anthem' },
      { capture: 'Delver 2/2 under the Anthem' },
    ],
  },
  {
    id: 'walker-creature',
    title: 'Planeswalkers that are creatures (Gideons)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Gideon Blackblade' },
      { add: 'BATTLEFIELD', card: 'Gideon, Champion of Justice' },
      { capture: 'Gideon Blackblade a creature on its turn' },
      { activate: 'Gideon, Champion of Justice', ability: 'becomes' },
      { capture: 'The 0 on the stack' },
      { resolve: true },
      { capture: 'Both Gideons creatures' },
    ],
  },
];
