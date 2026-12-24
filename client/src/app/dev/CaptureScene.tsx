import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from 'zustand';
import { GameSession } from '../../core/game/gameSession';
import { BOARD_SCENARIOS, SCENARIO_TOPICS } from '../../core/headless/boardScenarios';
import type { BoardCapture, ScenarioCaptures } from '../../core/headless/scenarioRunner';
import { EventBus } from '../../core/rpc/EventBus';
import type { ServerEvent } from '../../core/rpc/RpcClient';
import { api } from '../connection';
import { useCardInfoStore } from '../decks/cardInfo';
import { MatchStage } from '../match/MatchStage';

/**
 * Dev builds only (/dev/capture?id=<scenario>&step=<n>): a board a real server sent, saved by the board scenarios
 * (core/headless/boardScenarios.ts), on the match stage. The bar steps through the scenario's saved boards. A board
 * saved with the server's question is a game in play, asking it; answers go nowhere.
 */

const GAME_ID = 'dev-capture';

const CAPTURES = import.meta.glob<ScenarioCaptures>('./captures/*.json', { import: 'default' });

const TITLES = new Map(BOARD_SCENARIOS.map((scenario) => [scenario.id, scenario.title]));

/** a session fed only the saved board, and its question if it has one */
function sessionFor(capture: BoardCapture): GameSession {
  let deliver: (event: ServerEvent) => void = () => undefined;
  const bus = new EventBus({
    onEvent: (listener) => {
      deliver = listener;
      return () => undefined;
    },
    onSessionStart: () => () => undefined,
    onStatus: () => () => undefined,
  });
  const question = capture.question;
  const session = new GameSession(api, bus, { gameId: GAME_ID, playerId: capture.view.myPlayerId ?? null, mode: question ? 'play' : 'replay' });
  // the board alone has no view before it to remember a departed source from
  if (capture.lastKnown) session.store.setState({ lastKnown: capture.lastKnown });
  if (question) {
    deliver({ method: 'GAME_INIT', objectId: GAME_ID, messageId: 0, data: capture.view });
    deliver({ method: question.method, objectId: GAME_ID, messageId: 1, data: question.data } as ServerEvent);
    // the question can be older than the board (cards added since it was asked): the saved board goes last
    deliver({ method: 'GAME_UPDATE', objectId: GAME_ID, messageId: 2, data: capture.view });
  } else {
    session.setPerspective(capture.view.myPlayerId ?? 'me');
    session.showFrame(capture.view);
  }
  return session;
}

function CaptureStage({ capture }: { capture: BoardCapture }) {
  const session = useMemo(() => sessionFor(capture), [capture]);
  useEffect(() => () => session.dispose(), [session]);
  // the other players' printings, as the server answered when the board was saved
  useEffect(() => {
    if (capture.printings) useCardInfoStore.getState().remember(capture.printings);
  }, [capture]);
  const state = useStore(session.store);
  return state.view ? <MatchStage session={session} state={state} onLeave={() => undefined} /> : null;
}

export function CaptureScene() {
  const [params, setParams] = useSearchParams();
  const id = params.get('id') ?? '';
  const step = Number(params.get('step') ?? 0) || 0;
  const [loaded, setLoaded] = useState<ScenarioCaptures | null>(null);

  useEffect(() => {
    const load = CAPTURES[`./captures/${id}.json`];
    if (!load) return;
    let live = true;
    void load().then((captures) => {
      if (live) setLoaded(captures);
    });
    return () => {
      live = false;
    };
  }, [id]);

  const captures = loaded?.id === id ? loaded : null;
  const capture = captures?.captures[Math.min(step, captures.captures.length - 1)];

  if (!CAPTURES[`./captures/${id}.json`]) {
    return <p style={{ padding: 24, color: '#eee' }}>No saved boards for “{id}”. The list is on /dev.</p>;
  }

  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#0d1716' }}>
      <div data-testid="capture-steps" style={{ position: 'absolute', top: 0, left: 340, right: 340, zIndex: 10000, background: 'rgb(13 23 22 / 0.8)', display: 'flex', flexWrap: 'wrap', gap: 6, padding: 8, color: '#eee', fontFamily: 'system-ui', fontSize: 13 }}>
        <Link to="/dev" style={{ alignSelf: 'center', color: '#eee' }}>Dev scenes</Link>
        <select aria-label="Scenario" value={id} onChange={(event) => setParams({ id: event.target.value, step: '0' })} style={{ maxWidth: 360 }}>
          {SCENARIO_TOPICS.map((topic) => (
            <optgroup key={topic.title} label={topic.title}>
              {topic.ids.map((each) => <option key={each} value={each}>{TITLES.get(each) ?? each}</option>)}
            </optgroup>
          ))}
        </select>
        {captures?.captures.map((each, index) => (
          <button key={each.label} type="button" onClick={() => setParams({ id, step: String(index) })} style={{ fontWeight: each === capture ? 700 : 400 }}>{each.label}</button>
        ))}
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {capture && <CaptureStage key={`${id}/${step}`} capture={capture} />}
      </div>
    </div>
  );
}
