import { createApi } from '../../protocol/generated/api';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { GameSession, type GameSessionState } from '../game/gameSession';
import type { LastKnown } from '../game/lastKnown';
import type { Command } from '../game/interaction';
import { isPromptEvent, type PromptEventName } from '../game/prompt';
import { EventBus } from '../rpc/EventBus';
import { RpcClient } from '../rpc/RpcClient';
import { deck } from './botGame';
import type { BoardScenario, ScenarioStep } from './boardScenarios';
import { chooseBotCommand } from './simpleBot';

export interface BoardCapture {
  label: string;
  view: GameView;
  /** the server's latest question, as it sent it */
  question?: { method: PromptEventName; data: unknown };
  /**
   * The printings the client looks up for the other players' permanents (they come without one), as the server
   * answered, so the capture viewer can show them without a server.
   */
  printings?: CardView[];
  /** the permanents that abilities on the stack come from, as the client last saw them before they left */
  lastKnown?: LastKnown;
}

export interface ScenarioCaptures {
  id: string;
  title: string;
  captures: BoardCapture[];
}

/** what the runner plays with: lands nobody casts anything with, so the board holds only the scenario's cards */
const DECK = deck('Scenario lands', [[40, 'Wastes']]);
const SETTLE_MS = 400;
const STEP_MS = 30_000;

/** The name of the cheat group that makes a scenario's step `index`, an `add` step. */
export function cheatGroup(scenario: BoardScenario, index: number): string {
  return `scenario ${scenario.id} ${index}`;
}

/**
 * The scenarios' `add` steps as groups of a test-mode server's cheats (`mage-server/config/init.txt`), one group per
 * step: `playScenario` asks for the cheat and picks the step's group.
 */
export function cheatFile(scenarios: readonly BoardScenario[]): string {
  return scenarios.flatMap((scenario) => scenario.steps.flatMap((step, index) => ('add' in step
    ? [`[${cheatGroup(scenario, index)}]`, `${step.add === 'HAND' ? 'hand' : 'battlefield'}:me:${step.card}:${step.amount ?? 1}`, '']
    : []))).join('\n');
}

/**
 * Plays one scenario on a test-mode server against its AI, through the client core as the app does, and returns the
 * board at each of its captures, as the server sent it. The server's cheats must hold `cheatFile`'s groups for it.
 */
export async function playScenario(serverUrl: string, scenario: BoardScenario, userName: string, log: (line: string) => void = () => undefined): Promise<ScenarioCaptures> {
  const rpc = new RpcClient({ stateDiffs: true });
  const bus = new EventBus(rpc);
  const api = createApi(rpc);
  await rpc.connect(serverUrl);
  let session: GameSession | null = null;
  try {
    if (!await api.connectUser(userName, 'testpass')) throw new Error(`${userName} could not sign in`);
    const roomId = await api.serverGetMainRoomId();
    const started = new Promise<{ gameId?: string; playerId?: string }>((resolve) => bus.on('START_GAME', (message) => resolve(message as { gameId?: string; playerId?: string })));
    const table = await api.roomCreateTable(roomId, {
      name: `Scenario ${scenario.id}`.slice(0, 30),
      gameType: 'Two Player Duel',
      deckType: 'Constructed - Freeform',
      winsNeeded: 1,
      playerTypes: ['HUMAN', 'COMPUTER_MAD'],
    });
    if (!table.tableId) throw new Error('no table');
    const playDeck = scenario.deck
      ? { name: scenario.id, cards: scenario.deck.map(([amount, cardName, setCode, cardNumber]) => ({ amount, cardName, setCode, cardNumber })), sideboard: [] }
      : DECK;
    if (!await api.roomJoinTable(roomId, table.tableId, userName, 'HUMAN', 1, playDeck)) throw new Error('seat refused');
    if (!await api.roomJoinTable(roomId, table.tableId, `AI ${userName}`.slice(0, 14), 'COMPUTER_MAD', 2, DECK)) throw new Error('AI seat refused');
    if (!await api.matchStart(roomId, table.tableId)) throw new Error('match did not start');
    const start = await withTimeout(started, 60_000, 'no START_GAME');
    if (!start.gameId) throw new Error('no game id');
    const gameId = start.gameId;
    const game = new GameSession(api, bus, { gameId, playerId: start.playerId ?? null, mode: 'play' });
    session = game;
    await api.gameJoin(gameId);

    let question: BoardCapture['question'];
    bus.onAny((event) => {
      if (event.objectId === gameId && isPromptEvent(event.method)) question = JSON.parse(JSON.stringify({ method: event.method, data: event.data })) as BoardCapture['question'];
    });
    const captures: BoardCapture[] = [];
    await toMyMain(game, false);
    const playerId = start.playerId;
    for (const [index, step] of scenario.steps.entries()) {
      log(`${scenario.id}: ${JSON.stringify(step)}`);
      const cheat = async () => {
        if (!playerId) throw new Error('no player id for the cheats');
        const group = cheatGroup(scenario, index);
        const asked = (state: GameSessionState) => state.interaction.prompt?.kind === 'chooseChoice';
        await api.cheatShow(gameId, playerId);
        await until(game, asked, 'the server offered no cheats (is it in test mode?)');
        const { prompt, headline } = game.getState().interaction;
        const choice = prompt?.kind === 'chooseChoice' ? prompt.choice : undefined;
        const keyed = Object.entries(choice?.keyChoices ?? {}).find(([, text]) => text.includes(group))?.[0];
        const plain = (choice?.choices ?? []).find((text) => text.includes(group));
        const value = keyed ?? plain;
        if (value === undefined) throw new Error(`no cheat group "${group}" offered at "${headline}"`);
        await answer(game, { type: 'string', value });
      };
      await play(game, step, captures, () => question, cheat, async (view) => {
        const wanted = othersPermanents(view).filter((permanent) => permanent.name && !permanent.original && !permanent.copy && !permanent.faceDown && !permanent.isToken);
        if (wanted.length === 0) return [];
        const found = await api.lookupCards(wanted.map((permanent) => ({ cardName: permanent.name!, setCode: permanent.expansionSetCode ?? '', cardNumber: permanent.cardNumber ?? '', amount: 1 })));
        return found.filter((card): card is CardView => !!card);
      });
    }
    await game.respond({ type: 'action', action: 'CONCEDE' }).catch(() => undefined);
    return { id: scenario.id, title: scenario.title, captures };
  } finally {
    session?.dispose();
    await api.disconnectSession(false).catch(() => undefined);
    rpc.disconnect();
  }
}

async function play(
  game: GameSession,
  step: ScenarioStep,
  captures: BoardCapture[],
  question: () => BoardCapture['question'],
  cheat: () => Promise<void>,
  lookUp: (view: GameView) => Promise<CardView[]>,
): Promise<void> {
  if ('capture' in step) {
    const view = game.getState().view;
    if (!view) throw new Error('no board to capture');
    const asked = step.question ? question() : undefined;
    if (step.question && !asked) throw new Error('no question to capture');
    const printings = await lookUp(view);
    const { lastKnown } = game.getState();
    captures.push({
      label: step.capture,
      view: JSON.parse(JSON.stringify(view)) as GameView,
      ...(asked ? { question: asked } : {}),
      ...(printings.length > 0 ? { printings } : {}),
      ...(Object.keys(lastKnown).length > 0 ? { lastKnown: JSON.parse(JSON.stringify(lastKnown)) as LastKnown } : {}),
    });
    return;
  }
  if ('add' in step) {
    const amount = step.amount ?? 1;
    const count = (state: GameSessionState) => (step.add === 'HAND' ? handCards(state.view) : myPermanents(state.view)).filter((card) => card.name === step.card).length;
    const before = count(game.getState());
    await cheat();
    await until(game, (state) => count(state) >= before + amount, `${step.card} never arrived`);
    await settle(game, []);
    return;
  }
  if ('cast' in step) {
    const view = game.getState().view;
    const card = [...handCards(view), ...graveyardCards(view)].find((each) => each.name === step.cast);
    if (!card?.id) throw new Error(`${step.cast} is not in hand or the graveyard`);
    await answer(game, { type: 'uuid', id: card.id });
    await settle(game, [...(step.targets ?? [])], { ability: step.ability, until: step.until, x: step.x });
    return;
  }
  if ('activate' in step) {
    // a stock server names a Room by both doors, locked or not
    const permanent = myPermanents(game.getState().view).find((each) => each.name === step.activate || each.name?.split(' // ').includes(step.activate));
    if (!permanent?.id) throw new Error(`${step.activate} is not on the battlefield: ${myPermanents(game.getState().view).map((each) => each.name).join(', ')}`);
    await answer(game, { type: 'uuid', id: permanent.id });
    await settle(game, [...(step.targets ?? [])], { ability: step.ability, paying: permanent.id, until: step.until });
    return;
  }
  if ('resolve' in step) {
    const stackSize = (state: GameSessionState) => Object.keys(state.view?.stack ?? {}).length;
    if (stackSize(game.getState()) === 0) {
      if (step.resolve === 'all') return;
      throw new Error('nothing on the stack to resolve');
    }
    do {
      const state = game.getState();
      const stack = stackSize(state);
      const pass = state.interaction.mainButton?.command;
      if (!pass) throw new Error('no way to pass priority');
      await answer(game, pass);
      await until(game, (now) => stackSize(now) < stack || (now.interaction.mode !== 'priority' && now.interaction.mode !== 'waiting'), 'the stack never resolved');
      if (await settle(game, [], { until: step.until }) === 'stopped') return;
    } while (step.resolve === 'all' && stackSize(game.getState()) > 0);
    return;
  }
  await toMyMain(game, true, step.nextTurn === 'stack');
}

interface Settling {
  /** the ability to pick when asked which one, by a piece of its text */
  ability?: string;
  /** the permanent being activated, never tapped for mana */
  paying?: string;
  /** stop, unanswered, at a question whose headline holds this text */
  until?: string;
  /** the answer when asked for X */
  x?: number;
}

/**
 * Answers whatever the game asks until the player has priority again (or a question matches `until`): targets by
 * name, an ability by its text.
 */
async function settle(game: GameSession, targets: string[], { ability, paying, until: stopAt, x }: Settling = {}): Promise<'priority' | 'stopped'> {
  const deadline = Date.now() + STEP_MS;
  // mana sources tapped for this step: a source the server lists but won't take isn't clicked again
  const tried = new Set<string>(paying ? [paying] : []);
  for (;;) {
    if (Date.now() > deadline) throw new Error(`stuck at "${game.getState().interaction.headline}"`);
    const state = await quiet(game);
    if (state.gameOver) throw new Error(`the game ended: ${state.gameOver}`);
    const { interaction, view } = state;
    if (stopAt && interaction.headline.toLowerCase().includes(stopAt.toLowerCase())) return 'stopped';
    if (interaction.mode === 'priority') {
      if (stopAt) throw new Error(`no question with "${stopAt}" came`);
      return 'priority';
    }
    let command: Command | null = null;
    const prompt = interaction.prompt;
    if (interaction.mode === 'payMana') {
      // mana already floating goes first: a source the server took but couldn't spend left its mana in the pool
      // (tried once per cost still owed: a colour can pay again once the cost has gone down)
      const floating = [...interaction.clickable].find(([id]) => id.startsWith('pool:') && !tried.has(`${id} ${interaction.headline}`));
      const lands = myPermanents(view).filter((each) => each.id && !tried.has(each.id) && interaction.clickable.has(each.id));
      const source = lands.find((each) => (each.cardTypes ?? []).includes('LAND') && !(each.cardTypes ?? []).includes('CREATURE')) ?? lands[0];
      if (floating) {
        tried.add(`${floating[0]} ${interaction.headline}`);
        command = floating[1];
      } else if (source?.id) {
        tried.add(source.id);
        command = { type: 'uuid', id: source.id };
      }
    } else if (prompt?.kind === 'amount' && x !== undefined) {
      command = { type: 'integer', value: x };
    } else if (prompt?.kind === 'chooseAbility' && ability) {
      const chosen = prompt.choices.find((choice) => choice.text.toLowerCase().includes(ability.toLowerCase()));
      if (!chosen) throw new Error(`no ability with "${ability}": ${prompt.choices.map((choice) => choice.text).join(' | ')}`);
      command = { type: 'uuid', id: chosen.id };
    } else if ((interaction.mode === 'target' || interaction.mode === 'pickCards') && prompt?.kind === 'target' && targets.length > 0) {
      const wanted = targets[0];
      const id = prompt.targets.find((each) => !interaction.selected.has(each) && nameOf(view, each) === wanted);
      if (id) {
        targets.shift();
        command = { type: 'uuid', id };
      } else if (interaction.selected.size > 0 && interaction.mainButton) {
        command = interaction.mainButton.command;
      }
    } else if (interaction.mode === 'target' && prompt?.kind === 'target' && !prompt.required && interaction.mainButton) {
      // a scenario names every target it wants: an "up to one" it didn't name gets none, so nothing is hit at random
      command = interaction.mainButton.command;
    }
    command ??= chooseBotCommand(view, interaction);
    if (!command) throw new Error(`nothing to answer "${interaction.headline}" (${interaction.mode})`);
    await answer(game, command);
  }
}

/**
 * Passes until the player has priority in their own first main phase (`next`: of their next turn), with an empty stack
 * or, `withStack`, with whatever went on it as the phase began (a Saga's chapter).
 */
async function toMyMain(game: GameSession, next: boolean, withStack = false): Promise<void> {
  const turn = game.getState().view?.turn ?? 0;
  const deadline = Date.now() + 120_000;
  for (;;) {
    if (Date.now() > deadline) throw new Error('never got to a main phase');
    const state = await quiet(game);
    if (state.gameOver) throw new Error(`the game ended: ${state.gameOver}`);
    const { view, interaction } = state;
    const mine = view?.activePlayerId === view?.myPlayerId;
    const empty = Object.keys(view?.stack ?? {}).length === 0;
    if (interaction.mode === 'priority' && mine && view?.step === 'PRECOMBAT_MAIN' && (empty || withStack) && (!next || (view?.turn ?? 0) > turn)) return;
    // passing by, nobody attacks (confirming no attackers is `true`), so the board changes only through the steps
    const command: Command | null = interaction.mode === 'declareAttackers'
      ? { type: 'boolean', value: true }
      : interaction.mode === 'priority'
        ? interaction.mainButton?.command ?? { type: 'boolean', value: false }
        : chooseBotCommand(view, interaction);
    if (!command) throw new Error(`nothing to answer "${interaction.headline}" (${interaction.mode})`);
    await answer(game, command);
  }
}

async function answer(game: GameSession, command: Command): Promise<void> {
  const before = game.getState();
  await game.respond(command);
  await until(game, (state) => state !== before && !state.awaitingServer && (state.interaction !== before.interaction || state.view !== before.view), 'the server never answered');
}

/** The state once nothing has changed for a moment and the player is being asked something. */
function quiet(game: GameSession): Promise<GameSessionState> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const give = setTimeout(() => {
      stop();
      reject(new Error(`no question within ${STEP_MS} ms: "${game.getState().interaction.headline}"`));
    }, STEP_MS);
    const check = () => {
      if (timer) clearTimeout(timer);
      const state = game.getState();
      if (state.awaitingServer || (state.interaction.mode === 'waiting' && !state.gameOver)) return;
      timer = setTimeout(() => {
        stop();
        resolve(game.getState());
      }, SETTLE_MS);
    };
    const unsubscribe = game.store.subscribe(check);
    const stop = () => {
      clearTimeout(give);
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
    check();
  });
}

function until(game: GameSession, done: (state: GameSessionState) => boolean, failure: string): Promise<void> {
  return withTimeout(new Promise<void>((resolve) => {
    const check = () => {
      if (!done(game.getState())) return;
      unsubscribe();
      resolve();
    };
    const unsubscribe = game.store.subscribe(check);
    check();
  }), STEP_MS, failure);
}

function withTimeout<T>(promise: Promise<T>, ms: number, failure: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(failure)), ms);
    promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    }, (error: unknown) => {
      clearTimeout(timer);
      reject(error instanceof Error ? error : new Error(String(error)));
    });
  });
}

function myPermanents(view: GameView | null | undefined): PermanentView[] {
  const me = view?.players?.find((player) => player.playerId === view.myPlayerId);
  return Object.values(me?.battlefield ?? {});
}

function othersPermanents(view: GameView): PermanentView[] {
  return (view.players ?? []).filter((player) => player.playerId !== view.myPlayerId).flatMap((player) => Object.values(player.battlefield ?? {}));
}

function handCards(view: GameView | null | undefined) {
  return Object.values(view?.myHand ?? {});
}

function graveyardCards(view: GameView | null | undefined) {
  const me = view?.players?.find((player) => player.playerId === view.myPlayerId);
  return Object.values(me?.graveyard ?? {});
}

/** What a scenario calls an object or player: its name, or "opponent" for the other player. */
function nameOf(view: GameView | null | undefined, id: string): string | undefined {
  for (const player of view?.players ?? []) {
    if (player.playerId === id) return player.playerId === view?.myPlayerId ? player.name : 'opponent';
    const permanent = player.battlefield?.[id];
    if (permanent) return permanent.name;
  }
  return view?.myHand?.[id]?.name;
}
