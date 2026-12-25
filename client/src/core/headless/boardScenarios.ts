/**
 * Boards to look at, set up on a real server and saved as the server sent them (`boardScenarios.live.test.ts` plays
 * them; `/dev/capture?id=<id>` draws each saved step). Each scenario starts at the player's first main phase with
 * an empty board: the server's cheats add its cards, then its steps play.
 */

export type ScenarioStep =
  /** the server's cheats: cards onto the player's battlefield or into their hand */
  | { add: 'BATTLEFIELD' | 'HAND'; card: string; amount?: number }
  /**
   * cast a card from hand, or else from the graveyard; `ability` picks a half or an Adventure by a piece of its text;
   * `targets` names what to choose when asked, in order ("opponent" for the other player). `until`: stop at the first
   * question whose headline holds this text, unanswered. `x`: the value chosen for X (else the least allowed).
   */
  | { cast: string; ability?: string; targets?: string[]; until?: string; x?: number }
  /** activate an ability of a permanent, picked by a piece of its text */
  | { activate: string; ability: string; targets?: string[]; until?: string }
  /** pass priority: the top of the stack resolves (`'all'`: until the stack is empty) */
  | { resolve: true | 'all'; until?: string }
  /**
   * pass until the player's next turn, at its first main phase (`'stack'`: stop there with what went on the stack as it
   * began, a Saga's chapter)
   */
  | { nextTurn: true | 'stack' }
  /**
   * save the board as it is now, under this label (`question`: with the question the server is asking, so
   * /dev/capture shows it as a game in play, with its dialog and what can be played)
   */
  | { capture: string; question?: boolean };

export interface BoardScenario {
  id: string;
  title: string;
  /**
   * The player's deck, for printings the cheats don't give (they add a card's default printing): amount,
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
    id: 'busy-stack',
    title: 'A spell and two triggers on the stack (Lightning Bolt and two Guttersnipes)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Guttersnipe', amount: 2 },
      lands('Mountain', 1),
      { add: 'HAND', card: 'Lightning Bolt' },
      { cast: 'Lightning Bolt', targets: ['opponent'] },
      { capture: 'Bolt and both triggers on the stack' },
    ],
  },
  {
    id: 'tokens',
    title: 'Tokens: a copy of a creature (Cackling Counterpart) and plain ones (Raise the Alarm)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Grizzly Bears' },
      lands('Island', 3),
      lands('Plains', 2),
      { add: 'HAND', card: 'Cackling Counterpart' },
      { add: 'HAND', card: 'Raise the Alarm' },
      { cast: 'Cackling Counterpart', targets: ['Grizzly Bears'] },
      { resolve: true },
      { cast: 'Raise the Alarm' },
      { resolve: true },
      { capture: 'Made this turn: summoning sick' },
      { nextTurn: true },
      { capture: 'A turn later' },
    ],
  },
  {
    id: 'busy-board',
    title: 'A busy board: many permanents in many states at once',
    steps: [
      lands('Plains', 7),
      lands('Forest', 3),
      lands('Island', 5),
      lands('Mountain', 2),
      { add: 'BATTLEFIELD', card: 'Grizzly Bears', amount: 2 },
      { add: 'BATTLEFIELD', card: 'Runeclaw Bear' },
      { add: 'BATTLEFIELD', card: 'Balduvian Bears' },
      { add: 'BATTLEFIELD', card: 'Serra Angel' },
      { add: 'BATTLEFIELD', card: 'Llanowar Elves' },
      { add: 'BATTLEFIELD', card: 'Raging Goblin' },
      { add: 'BATTLEFIELD', card: 'Bonesplitter' },
      { add: 'BATTLEFIELD', card: 'Mind Stone' },
      { add: 'BATTLEFIELD', card: 'Sol Ring' },
      { add: 'BATTLEFIELD', card: 'Gideon Blackblade' },
      { add: 'BATTLEFIELD', card: 'Invasion of Zendikar' },
      { add: 'HAND', card: 'Raise the Alarm' },
      { add: 'HAND', card: 'History of Benalia' },
      { cast: 'Raise the Alarm' },
      { resolve: true },
      { cast: 'History of Benalia' },
      { resolve: 'all' },
      { activate: 'Bonesplitter', ability: 'Equip', targets: ['Runeclaw Bear'] },
      { resolve: true },
      { nextTurn: 'stack' },
      { resolve: 'all' },
      { add: 'HAND', card: 'Raise the Alarm' },
      { add: 'HAND', card: 'Battlegrowth', amount: 2 },
      { add: 'HAND', card: 'Pressure Point' },
      { add: 'HAND', card: 'Shock' },
      { add: 'HAND', card: 'Cackling Counterpart' },
      { add: 'HAND', card: 'Pacifism' },
      { cast: 'Raise the Alarm' },
      { resolve: true },
      { cast: 'Battlegrowth', targets: ['Soldier Token'] },
      { resolve: true },
      { cast: 'Battlegrowth', targets: ['Runeclaw Bear'] },
      { resolve: true },
      { cast: 'Pressure Point', targets: ['Soldier Token'] },
      { resolve: true },
      { cast: 'Shock', targets: ['Serra Angel'] },
      { resolve: true },
      { cast: 'Cackling Counterpart', targets: ['Serra Angel'] },
      { resolve: true },
      { cast: 'Pacifism', targets: ['Balduvian Bears'] },
      { resolve: true },
      { capture: 'Everything at once' },
    ],
  },
  {
    id: 'token-piles',
    title: 'Soldier tokens in different states: made on two turns, one with a +1/+1 counter, one tapped',
    steps: [
      lands('Plains', 4),
      lands('Forest', 1),
      { add: 'HAND', card: 'Raise the Alarm' },
      { cast: 'Raise the Alarm' },
      { resolve: true },
      { nextTurn: true },
      { add: 'HAND', card: 'Raise the Alarm' },
      { add: 'HAND', card: 'Battlegrowth' },
      { add: 'HAND', card: 'Pressure Point' },
      // the counter and the tap go on before the new Soldiers come, so they land on an older one
      { cast: 'Battlegrowth', targets: ['Soldier Token'] },
      { resolve: true },
      { cast: 'Pressure Point', targets: ['Soldier Token'] },
      { resolve: true },
      { cast: 'Raise the Alarm' },
      { resolve: true },
      { capture: 'Four Soldiers: two made this turn, one with a counter, one tapped' },
    ],
  },
  {
    id: 'trigger-order',
    title: 'Ordering three triggers, two of them alike (two Guttersnipes and a Young Pyromancer)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Guttersnipe', amount: 2 },
      { add: 'BATTLEFIELD', card: 'Young Pyromancer' },
      lands('Mountain', 1),
      { add: 'HAND', card: 'Lightning Bolt' },
      { cast: 'Lightning Bolt', targets: ['opponent'], until: 'Pick triggered ability' },
      { capture: 'Asked which trigger goes on the stack first', question: true },
    ],
  },
  {
    id: 'scry',
    title: 'Scrying 2 (Preordain)',
    deck: [[10, 'Counterspell', '', ''], [10, 'Lightning Bolt', '', ''], [10, 'Llanowar Elves', '', ''], [10, 'Serra Angel', '', '']],
    steps: [
      lands('Island', 1),
      { add: 'HAND', card: 'Preordain' },
      { cast: 'Preordain' },
      { resolve: true, until: 'Scry' },
      { capture: 'Asked what to put on the bottom', question: true },
    ],
  },
  {
    id: 'target-in-pile',
    title: 'A spell targeting one land of a pile (Stone Rain on one of four Forests)',
    steps: [
      lands('Forest', 4),
      lands('Mountain', 3),
      { add: 'HAND', card: 'Stone Rain' },
      { cast: 'Stone Rain', targets: ['Forest'] },
      { capture: 'Stone Rain on the stack' },
    ],
  },
  {
    id: 'pay-preview',
    title: 'A spell to cast with lands of four colours (Izzet Charm)',
    steps: [
      lands('Island', 1),
      lands('Mountain', 1),
      lands('Forest', 1),
      lands('Plains', 1),
      { add: 'HAND', card: 'Izzet Charm' },
      { capture: 'Izzet Charm castable', question: true },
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
  {
    id: 'condition-hints',
    title: 'Conditions the server checks, met and not (Gideon Blackblade, Tide Shaper)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Gideon Blackblade' },
      { add: 'BATTLEFIELD', card: 'Tide Shaper' },
      { capture: "Gideon's turn condition met, Tide Shaper's Island condition not" },
    ],
  },
  {
    id: 'split-and-battle',
    title: 'A split card cast as one half, tapping a battle (Fire // Ice, Invasion of Zendikar)',
    steps: [
      lands('Forest', 4),
      { add: 'HAND', card: 'Invasion of Zendikar' },
      { cast: 'Invasion of Zendikar' },
      { resolve: 'all' },
      lands('Island', 2),
      { add: 'HAND', card: 'Fire // Ice' },
      { capture: 'The battle on the battlefield, Fire // Ice in hand' },
      { cast: 'Fire // Ice', ability: 'Ice', targets: ['Invasion of Zendikar'] },
      { capture: 'Ice on the stack, aimed at the battle' },
      { resolve: true },
      { capture: 'The battle tapped, Fire // Ice in the graveyard' },
    ],
  },
  {
    id: 'room',
    title: 'A Room, one door unlocked and then both (Bottomless Pool // Locker Room)',
    steps: [
      lands('Island', 6),
      { add: 'HAND', card: 'Bottomless Pool // Locker Room' },
      { capture: 'In hand' },
      { cast: 'Bottomless Pool // Locker Room', ability: 'Bottomless Pool' },
      { capture: 'One door on the stack' },
      { resolve: 'all' },
      { capture: 'Bottomless Pool unlocked, Locker Room locked' },
      { activate: 'Bottomless Pool', ability: 'Locker Room' },
      { resolve: 'all' },
      { capture: 'Both doors unlocked' },
    ],
  },
  {
    id: 'room-opponent',
    title: "An opponent's Room, one door locked (Bottomless Pool // Locker Room given away by Donate)",
    steps: [
      lands('Island', 4),
      { add: 'HAND', card: 'Bottomless Pool // Locker Room' },
      { cast: 'Bottomless Pool // Locker Room', ability: 'Bottomless Pool' },
      { resolve: 'all' },
      { add: 'HAND', card: 'Donate' },
      { cast: 'Donate', targets: ['opponent', 'Bottomless Pool'] },
      { resolve: 'all' },
      { capture: "The opponent's Room" },
    ],
  },
  {
    id: 'sacrificed-source',
    title: 'An ability whose source was sacrificed to activate it (Engineered Explosives with two charge counters)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Grizzly Bears' },
      lands('Island', 1),
      lands('Mountain', 1),
      { add: 'HAND', card: 'Engineered Explosives' },
      { cast: 'Engineered Explosives', x: 2 },
      { capture: 'Cast for X = 2, on the stack' },
      { resolve: 'all' },
      lands('Plains', 2),
      { capture: 'On the battlefield, two charge counters' },
      { activate: 'Engineered Explosives', ability: 'Destroy' },
      { capture: 'Sacrificed, its ability on the stack' },
    ],
  },
  {
    id: 'sacrificed-cause',
    title: 'A spell that counts a creature sacrificed to cast it (Fling, after Giant Growth on Grizzly Bears)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Grizzly Bears' },
      lands('Forest', 1),
      lands('Mountain', 2),
      { add: 'HAND', card: 'Giant Growth' },
      { cast: 'Giant Growth', targets: ['Grizzly Bears'] },
      { resolve: 'all' },
      { capture: 'Grizzly Bears pumped to 5/5' },
      { add: 'HAND', card: 'Fling' },
      { cast: 'Fling', targets: ['opponent', 'Grizzly Bears'] },
      { capture: 'Fling on the stack, the Bears in the graveyard' },
    ],
  },
  {
    id: 'room-unlock',
    title: "A Room's second door unlocked, its trigger on the stack (Unholy Annex // Ritual Chamber)",
    steps: [
      lands('Swamp', 8),
      { add: 'HAND', card: 'Unholy Annex // Ritual Chamber' },
      { cast: 'Unholy Annex // Ritual Chamber', ability: 'Unholy Annex' },
      { resolve: 'all' },
      { activate: 'Unholy Annex', ability: 'Ritual Chamber' },
      { capture: "Ritual Chamber's unlock trigger on the stack" },
      { resolve: 'all' },
      { capture: 'Both doors unlocked, the Demon made' },
    ],
  },
  {
    id: 'aftermath',
    title: 'An aftermath card, each half cast (Cut // Ribbons)',
    steps: [
      { add: 'BATTLEFIELD', card: 'Grizzly Bears' },
      lands('Mountain', 2),
      { add: 'HAND', card: 'Cut // Ribbons' },
      { capture: 'In hand' },
      { cast: 'Cut // Ribbons', ability: 'Cut', targets: ['Grizzly Bears'] },
      { capture: 'Cut on the stack' },
      { resolve: true },
      lands('Swamp', 3),
      { capture: 'In the graveyard' },
      { cast: 'Cut // Ribbons', ability: 'Ribbons', until: 'X' },
      { capture: 'Ribbons cast from the graveyard, choosing X', question: true },
    ],
  },
  {
    id: 'adventure',
    title: 'An Adventure cast, then on its adventure (Bonecrusher Giant)',
    steps: [
      lands('Mountain', 3),
      { add: 'HAND', card: 'Bonecrusher Giant' },
      { capture: 'In hand' },
      { cast: 'Bonecrusher Giant', ability: 'Stomp', targets: ['opponent'] },
      { capture: 'Stomp on the stack' },
      { resolve: true },
      { capture: 'On an adventure in exile' },
    ],
  },
  {
    id: 'flip',
    title: 'A flip card, flipped (Student of Elements given flying by Jump)',
    steps: [
      lands('Island', 3),
      { add: 'HAND', card: 'Student of Elements' },
      { add: 'HAND', card: 'Jump' },
      { cast: 'Student of Elements' },
      { capture: 'Cast, on the stack' },
      { resolve: true },
      { capture: 'Unflipped' },
      { cast: 'Jump', targets: ['Student of Elements'] },
      { resolve: true },
      { capture: 'The flip trigger on the stack' },
      { resolve: 'all' },
      { capture: 'Flipped: Tobita, Master of Winds' },
    ],
  },
];

/** The scenarios by what they show, in the order /dev lists them. Every scenario is in exactly one. */
export const SCENARIO_TOPICS: { title: string; ids: string[] }[] = [
  { title: 'Walkers, battles and Sagas', ids: ['planeswalker', 'granted-loyalty', 'walker-creature', 'battle', 'saga', 'saga-creatures', 'transformed-saga'] },
  { title: 'Card faces', ids: ['animated', 'full-art', 'textless', 'changed-dfc', 'condition-hints'] },
  { title: 'Card shapes', ids: ['split-and-battle', 'room', 'room-opponent', 'room-unlock', 'aftermath', 'adventure', 'flip'] },
  { title: 'Tokens and piles', ids: ['busy-board', 'tokens', 'token-piles', 'target-in-pile'] },
  { title: 'Stack and choices', ids: ['busy-stack', 'trigger-order', 'scry', 'pay-preview', 'sacrificed-source', 'sacrificed-cause'] },
];
