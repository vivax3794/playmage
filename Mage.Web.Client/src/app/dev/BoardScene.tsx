import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from 'zustand';
import { GameSession } from '../../core/game/gameSession';
import { EventBus } from '../../core/rpc/EventBus';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { api } from '../connection';
import { MatchStage } from '../match/MatchStage';
import { LiveCard } from '../ui/LiveCard';
import { printedBase } from '../../core/game/cardChanges';
import { useCardInfoStore } from '../decks/cardInfo';
import { entryKey, printingOf } from '../decks/deckModel';

/**
 * Dev builds only (/dev/board): a still board of permanents changed from their printing (granted and lost abilities,
 * new types, copies, face-down cards, cards held in exile), on a real match stage. `?scene=` picks one board.
 */

const NO_EVENTS = {
  onEvent: () => () => undefined,
  onSessionStart: () => () => undefined,
  onStatus: () => () => undefined,
};

type Fixture = { id: string; name: string; set: string; number: string } & Record<string, unknown>;

function card({ set, number, ...rest }: Fixture, controllerId: string): PermanentView {
  return {
    cardId: rest.id, expansionSetCode: set, cardNumber: number, controllerId, ownerId: controllerId,
    cardTypes: ['CREATURE'], subTypes: [], superTypes: [], rules: [], ...rest,
  } as PermanentView;
}

/** The printed card, as the servers send it in `original`. */
const printed = (fixture: Fixture): CardView => {
  const rest: CardView & { original?: unknown; copy?: unknown } = { ...card(fixture, 'me') };
  delete rest.original;
  delete rest.copy;
  return rest;
};

const BEARS: Fixture = { id: 'bears', name: 'Grizzly Bears', set: '10E', number: '268', manaCostLeftStr: ['{1}', '{G}'], manaValue: 2, subTypes: ['BEAR'], power: '2', toughness: '2', color: { green: true } };
const NIGHTHAWK: Fixture = { id: 'hawk', name: 'Vampire Nighthawk', set: 'FDN', number: '757', manaCostLeftStr: ['{1}', '{B}', '{B}'], manaValue: 3, subTypes: ['VAMPIRE', 'SHAMAN'], power: '2', toughness: '3', rules: ['Flying', 'Deathtouch', 'Lifelink'], color: { black: true } };
const FLESHRAKER: Fixture = { id: 'raker', name: 'Glaring Fleshraker', set: 'MH3', number: '7', manaCostLeftStr: ['{2}', '{C}'], manaValue: 3, subTypes: ['ELDRAZI', 'DRONE'], power: '2', toughness: '2', rules: ['Whenever you cast a colorless spell, create a 0/1 colorless Eldrazi Spawn creature token with "Sacrifice this token: Add {C}."', 'Whenever another colorless creature you control enters, Glaring Fleshraker deals 1 damage to each opponent.'] };
const FOREST: Fixture = { id: 'forest', name: 'Forest', set: 'FDN', number: '280', cardTypes: ['LAND'], superTypes: ['BASIC'], subTypes: ['FOREST'], rules: ['({T}: Add {G}.)'] };
const SERRA: Fixture = { id: 'serra', name: 'Serra Angel', set: 'FDN', number: '740', manaCostLeftStr: ['{3}', '{W}', '{W}'], manaValue: 5, subTypes: ['ANGEL'], power: '4', toughness: '4', rules: ['Flying', 'Vigilance'], color: { white: true } };
const RING: Fixture = { id: 'ring', name: 'Oblivion Ring', set: 'MM2', number: '29', cardTypes: ['ENCHANTMENT'], manaCostLeftStr: ['{2}', '{W}'], manaValue: 3, rules: ['When Oblivion Ring enters, exile another target nonland permanent.', 'When Oblivion Ring leaves the battlefield, return the exiled card to the battlefield under its owner\'s control.'], color: { white: true } };

const SCENES: Record<string, { mine: PermanentView[]; theirs: PermanentView[] }> = {
  changed: {
    mine: [
      card(BEARS, 'me'),
      // pumped with a counter and given flying (an equipment or an aura's effect)
      card({ ...BEARS, id: 'bears2', power: '3', toughness: '3', rules: ['Flying'], counters: [{ name: '+1/+1', count: 1 }], original: printed(BEARS) }, 'me'),
      // a land that is also a 3/3 Elemental creature with haste
      card({ ...FOREST, id: 'animated', cardTypes: ['LAND', 'CREATURE'], subTypes: ['FOREST', 'ELEMENTAL'],power: '3', toughness: '3', rules: ['({T}: Add {G}.)', 'Haste'], original: printed(FOREST) }, 'me'),
      // a token copy of Fleshraker (Echoes of Eternity)
      card({ ...FLESHRAKER, id: 'rakercopy', isToken: true, copy: true, original: printed(FLESHRAKER) }, 'me'),
      card({ ...FLESHRAKER, summoningSickness: true }, 'me'),
      card({ ...FOREST, tapped: true }, 'me'),
    ],
    theirs: [
      // turned into a 1/1 Frog with no abilities; an opponent's permanent comes without `original`
      card({ ...NIGHTHAWK, id: 'frog', subTypes: ['FROG'], power: '1', toughness: '1', rules: [], color: { blue: true } }, 'them'),
      card(SERRA, 'them'),
      card(RING, 'them'),
      card({ id: 'morph', name: '', set: '', number: '', faceDown: true, morphed: true, power: '2', toughness: '2' }, 'them'),
    ],
  },
};

/** What the card database would answer for the opponent's cards (the scene has no server to ask). */
const DATABASE = [BEARS, NIGHTHAWK, FLESHRAKER, FOREST, SERRA, RING].map(printed);

function view(scene: keyof typeof SCENES): GameView {
  const { mine, theirs } = SCENES[scene];
  return {
    players: [
      { playerId: 'me', name: 'Alice', life: 20, handCount: 3, libraryCount: 40, battlefield: Object.fromEntries(mine.map((each) => [each.id, each])), graveyard: {} },
      { playerId: 'them', name: 'Bob', life: 20, handCount: 4, libraryCount: 41, battlefield: Object.fromEntries(theirs.map((each) => [each.id, each])), graveyard: {} },
    ],
    step: 'PRECOMBAT_MAIN',
    phase: 'PRECOMBAT_MAIN',
    turn: 5,
    activePlayerId: 'me',
    activePlayerName: 'Alice',
    priorityPlayerName: 'Alice',
    combat: [],
    stack: {},
  } as unknown as GameView;
}

export function BoardScene() {
  const [params] = useSearchParams();
  const scene = (params.get('scene') ?? 'changed') as keyof typeof SCENES;
  const session = useMemo(() => new GameSession(api, new EventBus(NO_EVENTS), { gameId: 'dev-board', playerId: null, mode: 'replay' }), []);
  useEffect(() => () => session.dispose(), [session]);
  const state = useStore(session.store);
  const remember = useCardInfoStore((store) => store.remember);
  const database = useCardInfoStore((store) => store.info);
  useEffect(() => remember(DATABASE), [remember]);

  useEffect(() => {
    session.setPerspective('me');
    session.showFrame(view(SCENES[scene] ? scene : 'changed'));
  }, [session, scene]);

  if (params.has('gallery')) {
    const { mine, theirs } = SCENES[SCENES[scene] ? scene : 'changed'];
    return (
      <div style={{ position: 'fixed', inset: 0, background: '#0d1716', display: 'flex', flexWrap: 'wrap', gap: 16, padding: 16, alignContent: 'flex-start' }}>
        {[...mine, ...theirs].map((each) => (
          <div key={each.id} style={{ width: Number(params.get('gallery')) || 260 }}>
            <LiveCard card={each} base={printedBase(each, each.isToken ? null : database.get(entryKey(printingOf(each))))} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0d1716' }}>
      {state.view && <MatchStage session={session} state={state} onLeave={() => undefined} />}
    </div>
  );
}
