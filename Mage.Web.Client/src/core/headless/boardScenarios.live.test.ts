/**
 * Plays every board scenario (boardScenarios.ts) on a server and saves the boards it captures, as the server sent
 * them, to src/app/dev/captures/<id>.json. `/dev/board?capture=<id>` draws them, and captures.test.tsx checks every
 * one draws. Needs a server whose games against the computer allow the practice tools:
 *
 *   MAGE_LIVE_SERVER=1 MAGE_SERVER_URL=ws://127.0.0.1:17172 npx vitest run src/core/headless/boardScenarios
 *
 * MAGE_SCENARIOS=<id>,<id> plays only those.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { BOARD_SCENARIOS } from './boardScenarios';
import { playScenario } from './scenarioRunner';

const SERVER_URL = process.env.MAGE_SERVER_URL ?? 'ws://127.0.0.1:17172';
const live = process.env.MAGE_LIVE_SERVER === '1';
const only = (process.env.MAGE_SCENARIOS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
const OUT = join(__dirname, '../../app/dev/captures');

describe.skipIf(!live)('board scenarios', () => {
  for (const scenario of BOARD_SCENARIOS.filter((each) => only.length === 0 || only.includes(each.id))) {
    test(scenario.id, { timeout: 240_000 }, async () => {
      const result = await playScenario(SERVER_URL, scenario, `scn${Date.now() % 1_000_000}`, (line) => console.log(line));
      expect(result.captures.length).toBe(scenario.steps.filter((step) => 'capture' in step).length);
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `${scenario.id}.json`), `${JSON.stringify(result)}\n`);
    });
  }
});
