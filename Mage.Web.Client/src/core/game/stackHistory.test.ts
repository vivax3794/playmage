import { describe, expect, it } from 'vitest';
import type { CardView, GameView } from '../../protocol/generated/views';
import { parsePrompt } from './prompt';
import { followStack, resolvingStack, type StackFollow, type StackRequests } from './stackHistory';

/** A view whose stack holds `objects`, top first: [id, controller] or a card. */
const stack = (...objects: ([string, string | undefined] | CardView)[]) =>
  ({
    stack: Object.fromEntries(objects.map((object) => {
      const card = Array.isArray(object) ? { id: object[0], controllerId: object[1] } as CardView : object;
      return [card.id, card];
    })),
  }) as GameView;

/** A triggered ability as the servers send it: its controller only on its source card. */
const trigger = (id: string, controllerId: string, more: Partial<CardView> = {}): CardView =>
  ({ id, abilityType: 'TRIGGERED_NONMANA', sourceCard: { id: `${id}-source`, controllerId }, ...more }) as CardView;

type Step =
  /** the player clicks a card or ability at priority, or presses Resolve the stack, or Cancel */
  | 'act' | 'resolve' | 'cancel'
  /** the server asks for priority with this stack */
  | GameView;

/** Whether the stack is resolving after each step that gives the player priority. */
function run(steps: Step[], autoResolve = true): boolean[] {
  let follow: StackFollow | null = null;
  let requests: StackRequests = { acted: 0, resolve: 0, cancel: 0 };
  let view: GameView = stack();
  let prompt = parsePrompt('GAME_SELECT', { message: 'Play instants and activated abilities' });
  const out: boolean[] = [];
  for (const step of steps) {
    if (step === 'act') requests = { ...requests, acted: requests.acted + 1 };
    else if (step === 'resolve') requests = { ...requests, resolve: requests.resolve + 1 };
    else if (step === 'cancel') requests = { ...requests, cancel: requests.cancel + 1 };
    else {
      view = step;
      prompt = parsePrompt('GAME_SELECT', { message: 'Play instants and activated abilities' });
    }
    follow = followStack(follow, view, prompt, requests, 'me', autoResolve);
    if (typeof step !== 'string') out.push(resolvingStack(follow));
  }
  return out;
}

describe('resolving the stack', () => {
  it('resolves a life-gain land\'s trigger after the land is played', () => {
    expect(run(['act', stack(trigger('gain', 'me')), stack()])).toEqual([true, false]);
  });

  it('resolves a spell with its cast triggers and the triggers they cause', () => {
    expect(run(['act', stack(['cast-trigger', 'me'], ['spell', 'me']), stack(['second', 'me'], ['spell', 'me']), stack(['spell', 'me'])]))
      .toEqual([true, true, true]);
  });

  it('turns off when the opponent responds, and a plain pass doesn\'t turn it back on', () => {
    expect(run(['act', stack(['spell', 'me']), stack(['counter', 'them'], ['spell', 'me']), stack(['trigger', 'me'], ['spell', 'me']), stack(['spell', 'me'])]))
      .toEqual([true, false, false, false]);
  });

  it('resolves past what was on the stack when Resolve was pressed, until the opponent adds something new', () => {
    expect(run([stack(['counter', 'them'], ['spell', 'me']), 'resolve', stack(['trigger', 'me'], ['spell', 'me']), stack(['spell', 'me'])]))
      .toEqual([false, true, true]);
    expect(run([stack(['bolt', 'them']), 'resolve', stack(['shock', 'them'], ['bolt', 'them']), stack(['bolt', 'them'])]))
      .toEqual([false, false, false]);
  });

  it('doesn\'t start for a mana ability, the player\'s trigger caused by the opponent, or with auto-resolve off', () => {
    expect(run([stack(['bolt', 'them']), 'act', stack(['bolt', 'them']), stack(['trigger', 'me'], ['bolt', 'them'])])).toEqual([false, false, false]);
    expect(run(['act', stack(['gain', 'me'])], false)).toEqual([false]);
  });

  it('stops for an opponent\'s trigger caused by the player\'s spell, and on Cancel', () => {
    expect(run(['act', stack(['tax', 'them'], ['spell', 'me'])])).toEqual([false]);
    expect(run(['act', stack(['spell', 'me']), 'cancel', stack(['trigger', 'me'], ['spell', 'me'])])).toEqual([true, false]);
  });

  it('resolves a new stack of the player\'s own triggers: an ETB of the last object to resolve, an upkeep trigger', () => {
    expect(run([stack(['creature', 'them']), stack(), stack(trigger('etb', 'me'))])).toEqual([false, false, true]);
    expect(run([stack(['creature', 'them']), stack(trigger('etb', 'me'))])).toEqual([false, true]);
    expect(run([stack(trigger('upkeep', 'me'), trigger('warden', 'them'))])).toEqual([true]);
  });

  it('doesn\'t resolve a new stack with the opponent\'s doing in it, or with auto-resolve off', () => {
    expect(run([stack(trigger('etb', 'me'), trigger('ping', 'them', { targets: ['bear'] }))])).toEqual([false]);
    expect(run([stack(trigger('upkeep', 'me'))], false)).toEqual([false]);
  });

  it('resolves past an opponent\'s trigger they chose nothing for', () => {
    expect(run(['act', stack(trigger('soul-warden', 'them'), ['bear', 'me']), stack(['bear', 'me'])])).toEqual([true, true]);
  });

  it('stops for an opponent\'s trigger with targets or chosen modes', () => {
    expect(run(['act', stack(trigger('ping', 'them', { targets: ['bear'] }), ['bear', 'me'])])).toEqual([false]);
    expect(run(['act', stack(trigger('charm', 'them', { rules: ['Chosen mode: Draw a card.'] }), ['bear', 'me'])])).toEqual([false]);
  });

  it('treats objects of unknown controller as the opponent\'s', () => {
    expect(run(['act', stack(['mystery', undefined], ['spell', 'me'])])).toEqual([false]);
  });
});
