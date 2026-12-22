import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from 'zustand';
import { GameSession } from '../../core/game/gameSession';
import type { ScenarioCaptures } from '../../core/headless/scenarioRunner';
import { EventBus } from '../../core/rpc/EventBus';
import { api } from '../connection';
import { MatchStage } from '../match/MatchStage';

/**
 * Dev builds only (/dev/capture?id=<scenario>&step=<n>): a board a real server sent, saved by the board scenarios
 * (core/headless/boardScenarios.ts), on the match stage. The bar steps through the scenario's saved boards.
 */

const NO_EVENTS = {
  onEvent: () => () => undefined,
  onSessionStart: () => () => undefined,
  onStatus: () => () => undefined,
};

const CAPTURES = import.meta.glob<ScenarioCaptures>('./captures/*.json', { import: 'default' });

export function CaptureScene() {
  const [params, setParams] = useSearchParams();
  const id = params.get('id') ?? '';
  const step = Number(params.get('step') ?? 0) || 0;
  const [loaded, setLoaded] = useState<ScenarioCaptures | null>(null);
  const session = useMemo(() => new GameSession(api, new EventBus(NO_EVENTS), { gameId: 'dev-capture', playerId: null, mode: 'replay' }), []);
  useEffect(() => () => session.dispose(), [session]);
  const state = useStore(session.store);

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
  useEffect(() => {
    if (!capture) return;
    session.setPerspective(capture.view.myPlayerId ?? 'me');
    session.showFrame(capture.view);
  }, [session, capture]);

  if (!CAPTURES[`./captures/${id}.json`]) {
    return <p style={{ padding: 24, color: '#eee' }}>No saved boards for “{id}”. The list is on /dev.</p>;
  }

  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#0d1716' }}>
      <div data-testid="capture-steps" style={{ position: 'absolute', top: 0, left: 340, right: 340, zIndex: 10000, background: 'rgb(13 23 22 / 0.8)', display: 'flex', flexWrap: 'wrap', gap: 6, padding: 8, color: '#eee', fontFamily: 'system-ui', fontSize: 13 }}>
        <strong style={{ alignSelf: 'center' }}>{captures?.title}</strong>
        {captures?.captures.map((each, index) => (
          <button key={each.label} type="button" onClick={() => setParams({ id, step: String(index) })} style={{ fontWeight: each === capture ? 700 : 400 }}>{each.label}</button>
        ))}
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {state.view && capture && <MatchStage session={session} state={state} onLeave={() => undefined} />}
      </div>
    </div>
  );
}
