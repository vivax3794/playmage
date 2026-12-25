# Playmage, an XMage web client

This jj repo (colocated git, cloned from Playmat, an XMage fork with a Rust game host) holds Playmage: an XMage
client with a redesigned battlefield, stack and card zoom and many quality-of-life changes.

- `client/`: the web client (React).
- `gateway/`: TypeScript on Node. It fetches each listed server's release, builds and runs one proxy per server
  version, runs local test servers, and gives the client one address for all of them.
- `proxy/`: Java, a client of a stock server: our JSON-RPC front (from Playmat's bridge) over the session and card
  helpers of Nexus's `Mage.Proxy`, built against that server's own jars.

Plans, read both before starting and keep them current:
- `docs/XMAGE_PLAN.md`: the migration, the proxy and gateway, servers and versions, stock gaps. Its Status and
  "Next, in order" say where things stand.
- `docs/CLIENT_PLAN.md`: client UI work, design rules, server facts, things to report upstream.

Both are references, not diaries: shipped items shrink to a line under Done or History.

## Rules

- No server or engine code of our own. Playmat's Java server and Rust host are gone from the repo; they stay readable
  at the bookmark `playmat-client`, as reference only. The proxy is built against stock XMage jars, one set per
  server version, never against Playmat's. `proxy/UPSTREAM.md` records which files came from Nexus and how to pull
  later changes. Anything that makes a Playmat server look like XMage lives in the gateway, not the client.
- The proxy is ours: when the client lacks something a stock view doesn't carry, first see whether the proxy can
  supply it (it sees every view, callback and deck, has its server's card database, and its `JsonCodec` is ours).
  Check stock's view classes with `javap` on the release's `mage-common` jar in `gateway/.cache/releases`. Only what
  the engine never tells a client (an ability's outcome, a stack object's controller) is a real gap; those go in
  CLIENT_PLAN's "To report".
- One commit per change, stacked linearly; `git subtree` merges of Nexus into `proxy/` are the only merges. Never
  push, and never move `main`: it marks what the user pushed to their GitHub repo (`origin`, private for now), and
  they move and push it themselves. The other bookmark is `playmat-client`; make no others.
- Commit: `jj describe -m "web client: …\n\n…\n\nCo-Authored-By: …"`, then `jj new`. Prefixes: `web client:`,
  `proxy:`, `gateway:`, and `docs:` for this file and the plans. Fold a fix into an earlier commit with
  `jj squash --into <change id> <paths> --use-destination-message` (without the flag jj opens an editor and hangs).
- Every per-deck auto answer the client saves must be visible and removable in the deck UI (Saved answers), and gated by
  an in-game setting that Full Control turns off.
- UI text goes in the English catalogs (`client/src/app/i18n/en/*.ts`), read with `t()`. The client is English only.
- Names stay current: something named after a removed Playmat feature (career, home, coach) is renamed in the change
  that touches it. `playmat.*` storage keys stay, since renaming them loses users' saved data.
- Add tests with each change, and check visuals yourself with screenshots (below). Then pause for the user's review.
- The user plays the real games and reports what breaks. Don't script whole games: get the servers and client
  running, check with screenshots or a short scripted stretch, and hand over. Keep no lists of changes awaiting the
  user's check.
- Don't sign test names into public servers (beta, ymage.matoro.cc) without asking; use the local test server.
- Edits go through Edit/Write. A large uniform rewrite (a generated catalog, say) may use a one-off script, followed by
  `jj diff --stat`, a spot-check excerpt and the tests that read the data.

## Commands

Node 24 (`client/.nvmrc`). On the current host it is only in the Nix store; elsewhere use whatever `node` is on the
PATH, or `nix-shell -p nodejs_24`. There is no npx on the PATH (use `node_modules/.bin`) and no python (use node, or
`nix-shell -p imagemagick` for crops).

From `client/`:

```sh
export PATH=/nix/store/c3whhi07xzraxd4xz0q9ac8f0krcnda1-nodejs-slim-24.22.3/bin:$PWD/node_modules/.bin:$PATH
tsc -b
vitest run                      # or a path to scope it
eslint . --max-warnings 0
node scripts/check-accessibility.mjs
```

From `proxy/` (system `java` 17+ and `mvn`), against a release the gateway has already fetched:

```sh
mvn -B -q test -Dxmage.build=xmage.today_1.4.63-dev_2026-11-17_18-06 \
  -Dxmage.repo=file://$PWD/../gateway/.cache/repo
# one class: add -Dtest=RoomDoorsTest -Dsurefire.failIfNoSpecifiedTests=false; results in target/surefire-reports/
```

The release names are the folders in `gateway/.cache/releases`. The first run builds XMage's card database in
`proxy/db/` (about 260 MB, ignored) and takes a few minutes.

Sandbox off (`dangerouslyDisableSandbox: true`) for jj, Maven (writes `~/.m2`), Chromium, `java`/`javap` on the
cache's jars, live servers, gateways, `pgrep` and `gh`. With the sandbox off `$TMPDIR` differs; use the session
scratchpad.

## Servers and gateways

`npm start` in `gateway/` (sandbox off; `-- --log` for plain lines) runs a proxy for every server in
`gateway/servers.json` and takes clients on `ws://localhost:8787`, the sign-in screen's default. It rebuilds a proxy
whose sources are newer than its jar. Listed: `beta-local` (the beta release's test server, run by the gateway:
any name, cheats on, decks still checked), beta and ymage.matoro.cc. Then `vite` in `client/`.

- 8787 is the user's gateway. Check with `pgrep -af "mage-proxy|mage-server|dist/main.js"` before starting one, and
  stop only processes you started.
- A gateway of your own: `node dist/main.js --port 8797 --proxy-port 8798 --servers <file> --log` from `gateway/`,
  with a servers file in the scratchpad, for example
  `[{ "id": "beta-local", "home": "https://xmage.today/", "host": "localhost", "port": 17171, "local": true }]`.
  A local ymage test server is the same entry with `"id": "ymage-local"` and `"home": "https://ymage-project.github.io/"`.
- Local test servers use port 17171 and their release folder, so only one runs at a time: yours only while the user's
  gateway has none running, and beta's and ymage's not side by side (XMAGE_PLAN step 4).
- The live tests' header (`client/src/core/headless/boardScenarios.live.test.ts`) says how to play the board
  scenarios on a test server through its cheats (`config/init.txt` in the release's `xmage/mage-server`). Delete the
  `init.txt` afterwards.

## A new machine

Ignored and rebuilt on first use: `client/node_modules` and `gateway/node_modules` (`npm ci` in each),
`gateway/.cache` (releases, a Maven repository of their jars and built proxies: about 4 GB, downloaded on the
gateway's first start), `proxy/db` and `proxy/target`. Chromium for screenshots comes from the PATH, or
`CHROMIUM=<path>`. The launcher install at `/home/viv/magic` that XMAGE_PLAN mentions is optional.

## Screenshots

Dev-only scenes on the real match stage: `/dev/board` (permanents changed from their printing, `?gallery=<px>` for a
grid of generated cards), `/dev/combat` and `/dev/capture?id=&step=` (the captures, boards played on a local test
server). `node scripts/shot.mjs <path> <out.png> [--size WxH] [--wait ms] [--click sel]… [--hover sel] [--force]`
in `client/` starts vite, shoots with the system Chromium and stops vite (its header has the details). Write shots to
the scratchpad.

## Code notes

- React 19, Zustand, CSS Modules; vitest runs `.tsx` tests in happy-dom.
- Lint forbids setState inside an effect: derive state during render. Component files may only export components.
- Wire enums are upper-case names (`subTypes: ['BEAR']`); a card's cost is `manaCostLeftStr: ['{1}', '{G}']`. Keep
  enums open strings: servers on different XMage builds add values.
- `original` (a permanent's printing) comes only for your own permanents and tokens; copies carry the copied card's
  printing and `copy: true`.
- `client/src/protocol/generated/*.ts` are maintained by hand (the generator lived in Playmat's server).
