/**
 * Plays every board scenario (boardScenarios.ts) on a test-mode server and saves the boards it captures, as the server
 * sent them, to src/app/dev/captures/<id>.json. `/dev/board?capture=<id>` draws them, and captures.test.tsx checks
 * every one draws. The scenarios' cards come from the server's cheats, so the test writes them to the server's
 * config/init.txt first, replacing what is there. With the gateway's local test server:
 *
 *   MAGE_LIVE_SERVER=1 MAGE_SERVER_URL=ws://127.0.0.1:8787 \
 *     MAGE_CHEATS=../gateway/.cache/releases/<release>/xmage/mage-server/config/init.txt \
 *     vitest run src/core/headless/boardScenarios
 *
 * MAGE_SCENARIOS=<id>,<id> plays only those.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { BOARD_SCENARIOS } from './boardScenarios';
import { cheatFile, playScenario } from './scenarioRunner';

const SERVER_URL = process.env.MAGE_SERVER_URL ?? 'ws://127.0.0.1:8787';
const CHEATS = process.env.MAGE_CHEATS ?? '';
const live = process.env.MAGE_LIVE_SERVER === '1';
const only = (process.env.MAGE_SCENARIOS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
const OUT = join(__dirname, '../../app/dev/captures');
const scenarios = BOARD_SCENARIOS.filter((each) => only.length === 0 || only.includes(each.id));

describe.skipIf(!live)('board scenarios', () => {
  beforeAll(() => {
    if (!CHEATS) throw new Error('MAGE_CHEATS names the test server\'s config/init.txt');
    writeFileSync(CHEATS, cheatFile(scenarios));
  });

  for (const scenario of scenarios) {
    test(scenario.id, { timeout: 240_000 }, async () => {
      const result = await playScenario(SERVER_URL, scenario, `scn${Date.now() % 1_000_000}`, (line) => console.log(line));
      expect(result.captures.length).toBe(scenario.steps.filter((step) => 'capture' in step).length);
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `${scenario.id}.json`), `${JSON.stringify(result)}\n`);
    });
  }
});
