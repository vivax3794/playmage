import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { apiOn } from '../connection';
import type { TurnCombatStops } from '../../core/game/autoPass';
import type { BroadcastDelay } from '../../core/game/broadcastDelay';
import { serverStops } from '../../core/game/stops';
import type { UserData, UserSkipPrioritySteps } from '../../protocol/generated/views';
import type { CardImageRef } from '../../core/images/imageLinks';
import { readJson, writeJson } from './persist';
import { useSession } from './session';
import { lookOn } from './signInBook';
import type { MatchSize } from '../match/matchLayout';
import type { TheirCloth } from '../match/playmats';

export interface PlaySettings {
  /** tap lands automatically when the payment is unambiguous */
  autoPayMana: boolean;
  /** leave mana already in the pool for manual payment (the inverse of Use floating mana automatically) */
  autoPayRestricted: boolean;
  /** ask before passing with mana in the pool */
  confirmEmptyManaPool: boolean;
  /** order simultaneous triggers automatically when it doesn't matter */
  autoOrderTriggers: boolean;
  /** tap the creatures that crew a Vehicle when only one group of them makes sense (local only) */
  autoCrew: boolean;
  /** auto-pay also covers hybrid, two-or-color, snow and Phyrexian symbols (Phyrexian with mana only; local only) */
  autoPayHybrid: boolean;
  /** auto-pay also taps "any color" sources, last, for the color still owed (local only) */
  autoPayAnyColor: boolean;
  /** ...and sources that hurt (painlands, City of Brass) when nothing else can pay (local only) */
  autoPayPainful: boolean;
  /** ...and sources that sacrifice themselves (Treasure, Eldrazi Spawn), when nothing else can pay (local only) */
  autoPaySacrifice: boolean;
  /** auto-pay the cost of an X spell once X is announced (local only) */
  autoPayX: boolean;
  /** answers saved for the deck being played are given without asking, such as a land's mana ability for a spell (local only) */
  deckAnswers: boolean;
  /** simultaneous triggers the deck's saved order places, every one, go on the stack in that order without asking (local only) */
  knownTriggerOrder: boolean;
  /** the X chooser starts at the most the player can pay (local only) */
  xDefaultsToMax: boolean;
  /** a menu with a single option picks it (local only) */
  skipSingleChoice: boolean;
  /** "choose any number" prompts start with the obvious answers ticked, such as proliferate (local only) */
  smartPreselect: boolean;
  /** attackers attack the opponent unless dragged onto a planeswalker or battle (1v1, local only) */
  attackPlayerByDefault: boolean;
  /** auto-select the target player in 1v1 games: opponent for harmful effects, yourself for helpful ones (local only) */
  autoTargetPlayer: boolean;
  /** combat damage is assigned without asking when only one split makes sense (local only) */
  autoAssignDamage: boolean;
  /** trample: lethal to the blockers and the rest to the player, without asking (local only) */
  autoAssignTrample: boolean;
  /** the hand is sorted: lands first, then by mana value and color (local only) */
  sortHand: boolean;
  /** shipped starter decks stay out of the library and deck pickers (local only) */
  hideStarterDecks: boolean;
  /** the turn ladder shows both turns' stops side by side, not just the turn being played (local only) */
  ladderBothTurns: boolean;
  /** revealed cards fade away after a few seconds (local only) */
  autoDismissReveals: boolean;
  /** battlefield cards are drawn smaller, so big boards stay roomy (local only) */
  compactBoard: boolean;
  /** pick the only legal target automatically (0 off, 1 when obvious, 2 always) */
  autoTargetLevel: 0 | 1 | 2;
  /** where the game stops to give you priority */
  stops: UserSkipPrioritySteps;
  /** combat steps where the client doesn't pass for you once creatures attack (local only) */
  combatStops: TurnCombatStops;
  /** card motion: placed, flown between zones */
  animations: boolean;
  /** spells resolving: the burst on the stack, bolts of noncombat damage and planeswalker beams (damage numbers stay;
   * local only) */
  spellEffects: boolean;
  /** combat: weighted hits with recoil, keyword effects and heavier landings, or the plain lunges (#413; local only) */
  combatFx: 'fancy' | 'simple';
  /** opponents may ask to see your hand */
  allowHandRequests: boolean;
  /** pass priority for the player when they have nothing to cast, play or activate (local only) */
  autoPass: boolean;
  /** answer "no attacks" / "no blocks" when nothing can attack or block (local only) */
  autoSkipCombat: boolean;
  /** stop for permanents' activated abilities during the opponent's turn (local only) */
  abilitiesOnTheirTurn: boolean;
  /** don't take priority back after casting a spell or activating an ability: it resolves unless the opponent responds */
  passAfterCasting: boolean;
  /** game sounds (synthesized, local only); M toggles it during a game */
  sound: boolean;
  /** master volume, 0 to 1 */
  volume: number;
  /** only your turn, decisions, the clock and the result make a sound */
  importantCuesOnly: boolean;
  /** a short chime when a triggered ability goes on the stack (else the spell cue) */
  triggerSounds: boolean;
  /** browser notifications while the tab is in the background: your move, a draft pick, a game starting, a whisper */
  notifications: boolean;
  /** which of those notify (with notifications on), one switch per kind (#208; local only) */
  notifyOn: NotifyOn;
  /** a chime when someone sits down at a table you host (#209; local only) */
  tableJoinSound: boolean;
  /** profile: the sigil shown for the player (server avatar ids 10 to 32; 10 shows the initial) */
  avatarId: number;
  /** profile: a country code ("de") or "world" */
  flag: string;
  /** the table: the cloth your half is dyed in (match/playmats.ts; local only) */
  matCloth: string;
  /** the table: the opponents' half, the same cloth, a darker shade of it or another cloth (local only) */
  theirCloth: TheirCloth;
  /** the table: the art printed across it: the cloth's painting, your deck's cover, a card you chose, or none (local only) */
  matArt: 'painting' | 'deck' | 'card' | 'none';
  /** the table: the chosen card when matArt is 'card' */
  matCard: CardImageRef | null;
  /** watching: the game is shown this many seconds behind, so a stream of it can't give the players away (local only) */
  broadcastDelay: BroadcastDelay;
  /** watching: hands show as card backs, even ones the watcher may see (local only) */
  hideHands: boolean;
  /** watching and replays: the hovered card shows large at the side of the table, for stream viewers (local only) */
  largeZoom: boolean;
  /** playing: the hovered card opens bigger beside the pointer, to read rules text on a small screen (#147, local only) */
  bigZoom: boolean;
  /** playing: hand and battlefield cards zoom on hover; off, only while Peek at card is held, and a hovered hand card rises less (local only) */
  hoverZoom: boolean;
  /** playing: the creatures and the hand drawn bigger than the fitted layout, for a laptop screen (#147, local only) */
  matchSize: MatchSize;
  /** playing vs AI: pause on AI spells, resolutions and combat declarations in seconds (0 = instant, up to 5s in 0.5s steps; local only) */
  aiActionDelay: number;
  /** painted art (generated with an image model: icons, avatars, crests, sleeves, playmat prints) instead of the
   * drawn SVG and CSS art (local only) */
  paintedArt: boolean;
}

/** The kinds of browser notification a player can turn off one by one (#208). */
export type NotificationKind = 'whispers' | 'turn' | 'gameStart' | 'draft' | 'tableJoins';
export type NotifyOn = Record<NotificationKind, boolean>;
export const DEFAULT_NOTIFY_ON: NotifyOn = { whispers: true, turn: true, gameStart: true, draft: true, tableJoins: true };

const SETTINGS_KEY = 'playmat.settings';

/** Arena-like: the game moves on by itself whenever the player has no real decision. */
export const STREAMLINED: Partial<PlaySettings> = {
  autoPass: true, autoSkipCombat: true, abilitiesOnTheirTurn: false, passAfterCasting: true, autoPayMana: true, autoTargetLevel: 1, autoOrderTriggers: true,
  autoCrew: true, autoPayHybrid: true, autoPayAnyColor: true, autoPaySacrifice: true, autoPayX: true, deckAnswers: true, knownTriggerOrder: true, xDefaultsToMax: true, skipSingleChoice: true, smartPreselect: true, attackPlayerByDefault: true, autoTargetPlayer: true, autoAssignDamage: true,
};

/** Classic XMage: every stop and every choice is the player's. */
export const FULL_CONTROL: Partial<PlaySettings> = {
  autoPass: false, autoSkipCombat: false, abilitiesOnTheirTurn: true, passAfterCasting: false, autoPayMana: false, autoPayRestricted: true, autoTargetLevel: 0, autoOrderTriggers: false,
  autoCrew: false, autoPayHybrid: false, autoPayAnyColor: false, autoPayPainful: false, autoPaySacrifice: false, autoPayX: false, deckAnswers: false, knownTriggerOrder: false, xDefaultsToMax: false, skipSingleChoice: false, smartPreselect: false, attackPlayerByDefault: false, autoTargetPlayer: false, autoAssignDamage: false, autoAssignTrample: false,
};

export const DEFAULT_SETTINGS: PlaySettings = {
  autoPayMana: true,
  autoPayRestricted: true,
  confirmEmptyManaPool: true,
  autoOrderTriggers: true,
  autoCrew: true,
  autoPayHybrid: true,
  autoPayAnyColor: true,
  autoPayPainful: false,
  autoPaySacrifice: true,
  autoPayX: true,
  deckAnswers: true,
  knownTriggerOrder: true,
  xDefaultsToMax: true,
  skipSingleChoice: true,
  smartPreselect: true,
  attackPlayerByDefault: true,
  autoTargetPlayer: true,
  autoAssignDamage: true,
  autoAssignTrample: false,
  sortHand: true,
  hideStarterDecks: false,
  ladderBothTurns: true,
  autoDismissReveals: true,
  compactBoard: false,
  autoTargetLevel: 1,
  animations: true,
  spellEffects: true,
  combatFx: 'fancy',
  allowHandRequests: true,
  autoPass: true,
  autoSkipCombat: true,
  abilitiesOnTheirTurn: false,
  passAfterCasting: true,
  sound: true,
  volume: 0.6,
  importantCuesOnly: false,
  triggerSounds: true,
  notifications: false,
  notifyOn: DEFAULT_NOTIFY_ON,
  tableJoinSound: true,
  avatarId: 10,
  flag: 'world',
  matCloth: 'green',
  theirCloth: 'shade',
  matArt: 'deck',
  matCard: null,
  broadcastDelay: 0,
  hideHands: true,
  largeZoom: false,
  bigZoom: false,
  hoverZoom: true,
  matchSize: 'fit',
  aiActionDelay: 0,
  paintedArt: true,
  stops: {
    // where a play is likely to matter: both players' mains, combat and the opponent's end step; auto-pass still
    // passes them when there is nothing to cast or activate
    yourTurn: { upkeep: false, draw: false, main1: true, beforeCombat: true, endOfCombat: true, main2: true, endOfTurn: false },
    opponentTurn: { upkeep: false, draw: false, main1: true, beforeCombat: true, endOfCombat: true, main2: true, endOfTurn: true },
    stopOnDeclareAttackers: true,
    stopOnDeclareBlockersWithZeroPermanents: false,
    stopOnDeclareBlockersWithAnyPermanents: true,
    stopOnAllMainPhases: true,
    stopOnAllEndPhases: true,
    stopOnStackNewObjects: true,
  },
  combatStops: {
    yourTurn: { attackers: false, blockers: false },
    opponentTurn: { attackers: false, blockers: false },
  },
};

interface SettingsState {
  settings: PlaySettings;
  /**
   * Arena's full control, for this visit: the game stops at every step, nothing is passed for the player and priority
   * comes back after each spell. Not saved, like on Arena.
   */
  fullControl: boolean;
  setFullControl(on: boolean): void;
  update(patch: Partial<PlaySettings>): void;
  syncToServer(): Promise<void>;
}

/** The complete preference object the server keeps per user (every field is required server side). */
export function toUserData(settings: PlaySettings, fullControl = false): UserData {
  return {
    groupId: 0,
    avatarId: settings.avatarId,
    allowRequestShowHandCards: settings.allowHandRequests,
    userSkipPrioritySteps: serverStops(settings.stops, fullControl),
    flagName: `${settings.flag || 'world'}.png`,
    askMoveToGraveOrder: false,
    manaPoolAutomatic: !fullControl && (settings.autoPayMana || !settings.autoPayRestricted),
    manaPoolAutomaticRestricted: settings.autoPayRestricted,
    passPriorityCast: settings.passAfterCasting && !fullControl,
    passPriorityActivation: settings.passAfterCasting && !fullControl,
    autoOrderTrigger: settings.autoOrderTriggers && !fullControl,
    autoTargetLevel: settings.autoTargetLevel,
    useSameSettingsForReplacementEffects: true,
    useFirstManaAbility: false,
    confirmEmptyManaPool: settings.confirmEmptyManaPool,
    userIdStr: '',
  };
}

export const AI_ACTION_DELAY_MAX = 5;

/** Clamps the AI action pacing delay to 0..5 seconds in 0.5-second steps. */
export function clampAiActionDelay(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(AI_ACTION_DELAY_MAX, Math.max(0, Math.round(n * 2) / 2));
}

function loadSettings(): PlaySettings {
  const loaded = { ...DEFAULT_SETTINGS, ...readJson<Partial<PlaySettings>>(SETTINGS_KEY, {}) };
  return { ...loaded, aiActionDelay: clampAiActionDelay(loaded.aiActionDelay) };
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: loadSettings(),
  fullControl: false,

  setFullControl(on) {
    if (get().fullControl === on) return;
    set({ fullControl: on });
    void get().syncToServer();
  },

  update(patch) {
    const nextPatch = patch.aiActionDelay !== undefined ? { ...patch, aiActionDelay: clampAiActionDelay(patch.aiActionDelay) } : patch;
    const settings = { ...get().settings, ...nextPatch };
    writeJson(SETTINGS_KEY, settings);
    set({ settings });
    void get().syncToServer();
  },

  /** every signed-in server gets the preferences, with its own sigil and flag where the player set one */
  async syncToServer() {
    const { phase, serverUrl, servers } = useSession.getState();
    if (phase !== 'signedIn') return;
    await Promise.all(servers.filter((server) => server.phase === 'signedIn').map((server) => {
      const look = lookOn(serverUrl, server.id);
      const settings = { ...get().settings, avatarId: look.avatarId ?? get().settings.avatarId, flag: look.flag ?? get().settings.flag };
      return apiOn(server.id).connectSetUserData(null, toUserData(settings, get().fullControl), 'web', '').catch(() => undefined);
    }));
  },
}));

// the server forgets preferences with the session: send them after every login, the silent one after a dropped
// connection included (a tablet waking up). Without them the server plays by its defaults, which skip the beginning
// of combat: a Vehicle Greasefang returns could not be crewed.
useSession.subscribe((state, previous) => {
  if (state.phase === 'signedIn' && state.loginCount !== previous.loginCount) {
    void useSettings.getState().syncToServer();
  }
});

const AUTOMATION_KEYS = [
  'autoCrew', 'autoPayHybrid', 'autoPayAnyColor', 'autoPayPainful', 'autoPaySacrifice', 'autoPayX', 'deckAnswers', 'knownTriggerOrder', 'xDefaultsToMax', 'skipSingleChoice',
  'smartPreselect', 'attackPlayerByDefault', 'autoTargetPlayer', 'autoAssignDamage', 'autoAssignTrample',
] as const;

/** The Settings → Play automations that answer or pre-fill for the player. */
export type Automation = Pick<PlaySettings, (typeof AUTOMATION_KEYS)[number]>;

/** The automations a match runs now: the player's toggles, every one off while full control is locked on. */
export function useAutomation(): Automation {
  return useSettings(useShallow((state) => Object.fromEntries(
    AUTOMATION_KEYS.map((key) => [key, state.settings[key] && !state.fullControl]),
  ) as unknown as Automation));
}
