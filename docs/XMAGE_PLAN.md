# Playmage: XMage-first migration

Playmage is the client in `client/`, turned from a Playmat client into an XMage client. It connects
to every server through our gateway (`gateway/`): stock XMage servers via our proxy (`proxy/`,
Nexus's server side with Playmat's client side), one per server version; later, maybe, Playmat servers via an adapter
that hides their platform. Playmat's platform and server side are removed from the repo. Client UI work lives in
`CLIENT_PLAN.md`; this file covers the migration, the proxy and the gateway.

The bookmark `playmat-client` (plpwuxlp) marks the last commit that runs on Playmat's own server. Playmat's Java bridge
and Rust host can be read there.

## Status

Where it stands (2026-12-25):
- The client signs in through the gateway to several servers at once and plays full games on stock servers (the
  user played on beta and the local test server). The lobby lists every signed-in server's tables, with each
  server's state; Host a table, the lobby chat and player list, Events and History work per server; games know their
  server.
- Decks are checked per server (2026-12-25): the proxy holds every seat and submitted deck to the table's format,
  test mode or not; joining and hosting check on the table's server first; the deck builder and import check on a
  server picked beside the format. Card search, printings and lookups in the builder still use the session's default
  server (the first signed in).
- AI opponents exist only as AI seats in Host a table: per seat a skill (1–10), a deck (random from our pool, a copy of
  the host's, or a shelf deck; an illegal one gives way to the host's) and, where the server lists Monte Carlo, the
  AI. A server listing no game AI offers no AI seats (`aiSeats.ts`, `AiSeatFields.tsx`). Playmat's
  quick "play the AI" flow (Save and play, the Guide's guided game with its coach tips, Play again, the AI settings
  dialog) was removed on 2026-12-25.
- The board scenarios play on stock test servers through their cheats, and all 29 `/dev` captures are stock data:
  26 from the beta release, the 3 Room ones from ymage's (beta's has XMage #15651). The proxy adds the Room door
  fields stock's `PermanentView` lacks, read from the permanent's name (`RoomDoors.java`).
- A reload doesn't sign in by itself (it stalled on remote servers): the sign-in screen opens on the last gateway
  with its servers and names filled in, and Sit down sends the restore tokens.
- The repo is on the user's GitHub (`origin`, `main`): a standalone repo, private for now, with the full XMage and
  Playmat history. Public or not is undecided. Before announcing it: tell Playmat's authors, and give beta's and
  ymage's admins a heads-up that a third-party client connects through a proxy. jj refuses to push XMage commits
  without an author, so a push that includes old history goes through `git push`. The remote-tracking `master` is
  Playmat's old tip.

Next, in order:
1. The assumption tests and a local ymage test server (step 4); the board scenarios run on stock now (step 4,
   "Scenarios"), so CLIENT_PLAN items that waited on scenes can have them.
2. The login screen rechecks a gateway it found offline (today only the browser's online event does).

History, condensed:
- 2026-12-23: steps 0–2. The strip is one commit (app bundle ~1 MB → 559 kB). Looks and effects cut to the design
  rules (CLIENT_PLAN 14–21): card and land styles, token art, signature effects, local avatars, frames, titles, pets,
  emotes, arrow colours and result stamps gone; sleeves and playmats kept (public/ ~97 MB → 21 MB). Rebranded as
  Playmage (storage keys unchanged); `/changes` removed; `scripts/shot.mjs` for screenshots. Nexus's proxy merged
  in and built against the beta release (332 tests), then cut to our JSON-RPC front.
- 2026-12-24: proxy card and deck calls (91 tests); the first full game on a stock server (beta release); the
  gateway (releases, builds, local test server, a proxy per server, the front on 8787, routing by id and `server`);
  ymage listed; multi-server sign-in; one lobby across servers; reader-tested docs.
- 2026-12-24/25: per-server Host a table, lobby chat and players, Events, History and games; the lobby's server line;
  no automatic sign-in; the repo cleaned for publishing and pushed.

## Decisions

- Order (2026-12-23): strip and rebrand first, then the gateway.
- Proxy (2026-12-23, replacing "Nexus pinned plus patches"): the proxy keeps Nexus's server-facing half and replaces
  Nexus's WebSocket protocol with Playmat's RPC front, so the client keeps its own protocol (XMage's views as JSON)
  and nothing is translated twice. Nexus's own JSON would have meant XMage → Nexus → XMage views in TypeScript,
  losing whatever Nexus flattens.
- Gateway (2026-12-23/24): TypeScript on Node; runs locally first and stays hostable; a terminal program with no web UI
  of its own; a consolidator that looks like one XMage server (below); Playmat servers would go through it too, with
  all Playmat faking there (step 6, low priority).
- No server to "play on" (user, 2026-12-24): every signed-in server is in use at once. Games, tables and chats are
  reached by their ids, which the gateway routes; calls without an id name their server.
- Search stays on the proxy's card database, not Scryfall: it shows only what that server implements. Deck import is
  deck list text only (no import by link, bookmarklet or "update from site").
- Repo (2026-12-25): a standalone GitHub repo, not a fork of Playmat (forks are left out of code search, their pull
  requests aim at the parent, and the project no longer shares Playmat's server); the history and readme credit
  Playmat, XMage and Nexus.

## Steps

0. Bookmark and docs. Done 2026-12-23.
1. **Strip.** Done 2026-12-23, one commit: Playmat's server side (the `Mage*` Java modules, `pom.xml`, `rust/`,
   `site/`, `ops/`, `docs/`, `archbench/`, `brand/`, `repository/`, `Utils/`, Makefile and release scripts) and the
   platform areas of the client (career, admin, swarm, solo, support, train, pets, home, replays, the social
   directory, `core/ai`, deck sync and sharing, emotes, Updates/Privacy/Terms, the Android app).
   `src/protocol/generated/*.ts` stay, maintained by hand (the generator lived in Mage.Server). Kept: the meta decks
   and AI deck pool (stock needs a deck for every computer seat), local match history and the game log, and looks
   as local customization.
2. **Rebrand as Playmage.** Done 2026-12-23. About credits XMage, Playmat and Nexus with links and licences, without
   listing which parts are Playmat's (that list shrinks with every change). Commits link to a source repo only when
   the build sets `VITE_SOURCE_REPO`. The logo is still Playmat's mark.
3. **Proxy and gateway.** Done 2026-12-24; how they work is below.
4. **Client through the gateway.** Done: two-phase sign-in (the gateway's address, then its servers from
   `gatewayServers`: one name, avatar and flag with per-server overrides, a password only ever per server), sessions
   per server, the merged lobby with server badges and the server line, Host a table, lobby chat, Events, History
   and games per server, deck checks per server, AI seats per server. Left:
   - AI seats in Events (Leftovers, "AI options").
   - The deck builder's card search, printings and lookups on the picked server (they use the default server; its
     `cardInfo` store is keyed by printing only, not by server).
   - Lobby filters (format and the like, as stock's client has).
   - Registration and password reset per server, when a listed server needs accounts (stock has `authRegister`,
     `authSendTokenToEmail`, `authResetPassword`).
   - `gatewayServers` says only ready or not; a proxy that failed to build looks like one still starting until a call
     returns "is unavailable". Add its phase to the answer.
   - **Scenarios through stock cheats.** Done 2026-12-25 for the board scenarios: `boardScenarios.live.test.ts`
     writes one cheat group per `add` step to the test server's `config/init.txt` (`MAGE_CHEATS`), and the runner
     calls the proxy's `cheatShow` and picks the group from "Choose commands group to run". Player names in the file:
     `me` (the one cheating), `opponent`/`computer`/`ai` (the first opponent). The `/dev` captures come from the beta
     release's test server, except the three Room scenarios, which come from a local ymage test server: the beta
     release enters a cast Room with both doors locked (XMage #15651). A local ymage server runs as a gateway entry
     `{ "home": "https://ymage-project.github.io/", "host": "localhost", "port": 17171, "local": true }`, but
     both releases' config.xml use port 17171, so it can't run beside beta's yet.
     Left: the other live tests (`headlessGame`, `botDraftEvent`, `commanderStarters`, `extraLand`, `greasefang`,
     `kickerCancel`, `mainStop`, `metaDecks`) still assume Playmat's server (port 17172, practice tools).
   - A local ymage test server (user, 2026-12-25): the gateway runs ymage's own `mage-full.zip` in test mode next to
     beta's, so scenarios and assumption tests run against both forks.
   - Scenario snapshots (user, 2026-12-25): live tests that play each board scenario and compare what the server
     sent and asked (the views, questions and printings a capture holds) with the saved capture, not how it draws.
     Ids, player names, timestamps and order that carries no meaning are normalised away, so the diff shows only a
     change in the server's data; one set of snapshots per server build, so beta and ymage can differ.
   - Assumption tests (user, 2026-12-25): live tests, one per server build, that check the server text and shapes the
     client parses: the trigger-order and scry/surveil prompt patterns, the prompt markers, the log lines
     `core/game/gameLog.ts` reads, die rolls, the "infinite loop" draw question. Each sets up the situation with
     cheats, answers nothing, and asserts the client's parser recognises what the server sent, so a server change
     (or a fork's) fails a test instead of silently breaking a feature.
   - Fallbacks for the missing view fields ("Stock view gaps"), one commit each, each checked by a scenario.
   - Avatars are XMage's: `userData.avatarId` (every seat's, in `PlayerView`) and the lobby's `UsersView.avatarId`.
     The pictures ship in the server's client jar (`mage-client-*.jar`: `/avatars/<id>.jpg` for 10–32, `i64.jpg` for
     64, `special/<id - 1000>.gif` for 1000 and up, ids outside those shown as 10), so the gateway serves them per
     server and version. Our avatar picker offers those ids and sends the choice on login. Playmat's sigils
     (`core/social/identity.ts`, `ui/SigilIcon`, `social/Avatar.tsx`) give way to the pictures.
   - Rebuild, don't rewire: everything under "Leftovers" is redesigned for stock (XMage's own errors and options),
     not the Playmat UI connected to new calls.
5. **Playmat servers, maybe** (low priority, decided 2026-12-23: Playmat's servers are little used, and the client
   has dropped most of the state they hold). An adapter in the gateway connects to the Playmat server, does its login,
   and answers or hides the platform calls (career, ladder, decks, social) so it behaves like a plain XMage server.
   Same protocol as our proxy, so game traffic passes through untranslated. Nothing before this step should
   special-case Playmat.

## How the proxy works

Nexus's `Mage.Proxy` (`https://github.com/Adamychen/xmage-nexus`, MIT, at 6a8943e5 of 2026-12-22), merged into
`proxy/` with its history by `git subtree` and cut in half, plus Playmat's WebSocket bridge
(`Mage.Server/src/main/java/mage/server/websocket/` at `playmat-client`). `proxy/UPSTREAM.md` lists which files came
from where and how to pull later Nexus changes. Stock `mage.remote.SessionImpl` (mage-common) does the JBoss
connection and callbacks. One proxy per server version, built against that version's jars.

- Front: `RpcServer` speaks the client's JSON-RPC; `StockApi` maps the client's calls onto `SessionImpl` ("Client
  calls by kind"); `StockSession` is the session half of Nexus's `ProxyClient`. From Playmat's bridge: `JsonCodec`
  (SimpleCardView names, UUIDs as strings, dates as epoch ms), `PromptMarkers` (`webPrompt`), the slim
  `END_GAME_INFO`, `OptionsMapper`, close code 4001. Callbacks go out as `{method, objectId, messageId, data}` with
  the stock `messageId`. A connection's requests run one after another, in order.
- Sessions: the restore token is the stock session id. A connection that logs in with a token the proxy still
  holds takes that session over without a new login (the old connection gets 4001); otherwise the token goes to
  the server as `restoreSessionId`. A session without a connection waits `--graceSecs` (180) and then logs out. A
  session that loses its server link closes its connection with 1012, so the client logs in again with its token.
  Another login of the same name within two minutes turns that close into 4001.
- Takeover: stock sends a game's START_GAME and state only once, so `StockSession` keeps each running game's
  START_GAME and latest state and replays them, with the open question, to a connection that takes the session
  over (the client waits 12 s for its games before calling them ended). Unchecked: what stock resends for a token
  the proxy no longer holds (proxy restarted, grace expired).
- Answered by the proxy itself: `setCapabilities` (no state diffs), `sessionUserName`, `sessionGetRestoreToken`,
  `gameResync` (the game's last unanswered prompt, as sent; dropped on undo, concede and passing), `gameStateResync`
  (false), a minimal `serverInfo` (server host and the proxy's XMage version).
- Errors: a refused call waits up to 1.6 s (login 4.5 s) for the server's `SHOW_USERMESSAGE` saying why and returns
  it as the error (-32000); a refusal without one answers false. A call without a session answers -32001
  "Not connected…", which the client takes as a lost session.
- Decks: `DeckJson` resolves a card without set or number to the importers' preferred printing on that server (stock
  `Deck.createCard` looks up only set and number), and moves named commanders to the sideboard, where XMage keeps
  them. Player action data gets its Java type (`StockApi.actionData`).
- Card and deck calls: `CardSearch` (Playmat's search ported; stock's `CardCriteria` runs the query and Playmat's
  extra filters run after it), `lookupCards`, `getExpansionSets`, `getBasicLandSets`, and `deckValidate` through
  `DeckFormats`, which registers the validators the server's `config.xml` names (`--serverConfig`). No Commander
  brackets (Playmat-only); the EDH power level is stock's. All work before login, so decks can be checked against a
  server you aren't signed in to.
- Card database: stock servers offer no card search or deck validation calls; each side builds an H2 database from
  the card classes in `mage-sets-<version>.jar` (~80 MB, minutes on first start), and the desktop client validates
  locally with the deck plugins. The proxy does the same from its server's jars, so printings and validation match
  what that server implements; `connect` waits until it is built. `ServerState.cardsContentVersion` and
  `expansionsContentVersion` say when it's stale. Only formats in the server's `deckTypes` are offered.
- The server's own check runs on joining (`joinTable`, constructed `joinTournament`) and on `submitDeck`, and not at
  all in test mode (`TableController`: `!Main.isTestMode() && !validate(deck)`). It refuses with "You (<name>) have
  an invalid deck for the selected <format> Format.…" or "Invalid deck for the selected <format> format.…", and a
  refused seat taken by the table's owner (an AI seat the owner adds too) removes the table. The proxy (`StockApi`
  `checkSeat`/`checkSubmitted`) runs the same check first on every server, with the same wording and removal; it
  finds the format from the table's `TableView.deckType`, which is the validator's name ("Commander" for "Variant
  Magic - Commander"; a tournament's has its boosters after it); `deckValidate` takes either name. It leaves
  a table it can't find or a format it hasn't registered to the server.

## How the gateway works

- `servers.json` lists the servers (id, launcher home, host, port, `local` for a test server it runs). The TUI shows
  each server's release, build, local server and proxy, connected clients and connections; `--log` gives plain lines
  for hosting. A second gateway on the same port exits at once.
- Releases: the launcher reads `<home>/config.json`; its `XMage.full` zip holds `mage-server/lib` and
  `mage-client/lib` (plugins included). Releases are labelled `<launcher host>_<build>`, since forks reuse build
  names; ymage's plain `mage-full.zip` takes its build from the config's `XMage.version`. Everything is cached in
  the ignored `gateway/.cache/` and re-checked on start.
- Builds: the jars go into a cache-local Maven repo and the proxy is built with `-Dmage.version`, run as a child on
  its own port (8788, 8789…), rebuilt when the server's version changes.
- Local test servers: the release's own `mage-server` in test mode (`-Dxmage.testMode=true`, system java) on the port
  in its `config.xml` (17171), from the shared release folder, so two gateways can't both run one.
- The front: clients connect to `ws://127.0.0.1:8787` (pages from other sites are refused: the gateway's own
  connections to proxies send no origin, so the proxies' check doesn't guard the browser side). Until a proxy is up
  the gateway answers `ping` and turns that server's calls away with "is still starting".
- Routing (`gateway/src/routes.ts`): a call goes by its `server` member, else by the first UUID in it the gateway has
  seen from a server (room, table, game, draft, tournament and chat ids are random UUIDs, so each belongs to one
  server), else to the first listed server. No per-method table. Replies and callbacks carry `server`, and
  `messageId`s count per server. A server's connection closing reaches the client as `GATEWAY_SERVER_CLOSED` while
  its own connection stays open. The protocol is in `gateway/README.md`, "Protocol".
- Every extension is optional with a default, and the gateway speaks XMage's call names and shapes. Parked idea: an
  "opaque" mode where stock clients connect and see one server; for the desktop client that needs a Java JBoss front
  and server picking in config.

## Leftovers

Kept on purpose: replay mode (stock has replays, and the dev scenes run in it); Restore defaults carrying `avatarId`
and `flag` (stock user data); `protocol/options.ts`'s `EmblemCardOption` (stock `MatchOptions` has emblem cards);
Send feedback (it reaches the server's operator, and says so); the English catalogs and `t()`. Names should describe
what things are now; historical names are fine only where renaming costs more than it's worth.

To rebuild for stock:
- **AI options.** Host a table has them (per seat a skill, a deck and, where listed, the AI; done 2026-12-25).
  Left: Events. The draft bot (`ComputerDraftPlayer`) joins only draft tournaments, drafts, then concedes every game,
  so draft events offer per AI seat "drafts and plays" (`COMPUTER_MAD`) or "drafts only" (`COMPUTER_DRAFT_BOT`),
  sealed seats only the game AI, each with a skill. Today `EventsScreen.tsx` fills every event with `COMPUTER_MAD`.
  Maybe later: random picks filtered by tier or excluded decks, as Playmat's AI settings dialog did (readable at
  `playmat-client`: `AiSettingsDialog.tsx`, `aiDeckPool.ts`); `aiDecks()` still takes those filters.
- **Host this table again** (instead of Playmat's Play again): at a game's end, a table you hosted can be hosted again
  on the same server with the same options, seats and AI skills. Stock has no rematch call, so it is a new table.
  The overlay's deck line for AI opponents went with Play again; the host knows each AI seat's deck and could show it.
- **Server-driven forms.** Stock `getServerState` carries `gameTypes` (min/max players, teams, `useRange`,
  `useAttackOption`), `tournamentTypes`, `playerTypes` (a server without AI plugins lists none), `deckTypes`,
  `draftCubes`, `testMode`, version and content versions. Every table or event form takes its choices from it: hide
  AI seats without AI player types (done in Host a table), take seat counts from the game type, show range of influence and attack option
  only where the game type says so. Audit TablesScreen, EventsScreen and `core/game/tableSetup.ts` for hard-coded
  lists. The AI limit (`maxAiOpponents`, 15 by default, draft bots not counted) isn't in `ServerState` and is checked
  only when creating a tournament: show the server's message when it refuses; don't guess the number.
- **Generated API.** Playmat-only methods (`githubStart`, `oidc*`, `inviteCheck`, `accessRequest`,
  `authRememberLogin`…) are still in `protocol/generated/api.ts` and `protocol.ts`; ~215 of ~300 API wrappers and
  229 of 299 view types are used only inside `generated/`. Trim to the gateway's protocol, with the callback
  leftovers `CAREER_PROGRESS`, `GAME_EMOTE`, `HOST_GAME`, `HOST_GAME_QUIT` and `AI_EVAL_REQ` (`core/rpc/EventBus.ts`).
- **Shell.** `MaintenanceChip` and `shell.maintenance*` (`AppShell.tsx`); `ServerInfo` fields only Playmat sends
  (`career`, `rustEngine`, `maintenance*`, `oidc*`, `turnstileSiteKey`, `ownerPending`, `support`, `sharedDecks`,
  `deckSync`), `GameRecord.replayId`.
- **Reconnect text.** `match/ReconnectScrim.tsx` ("restarted for an update") and `match.plate.disconnectedTitle`
  (promises Playmat's timeout).
- **Tables.** The Seed field (CLIENT_PLAN small checks) and the watcher count (`useWatchers`; stock has no
  `gameWatchers`, the error is caught).
- **Docs.** `client/docs/DesktopParityQaChecklist.md`; `test:e2e:app`/`test:e2e:import` ("a running local server",
  unchecked against stock); the PWA section's same-origin `/ws` and the `connection.ts` default for HTTPS pages,
  which describe Playmat's Docker setup: the gateway decides that address once it is hosted.

Protocol, still open:
- `ping` waits in the connection's request queue like every other call, so slow stock calls (a failed `connectUser`
  sleeps 3 s, table joins, card search) can starve the 20 s heartbeat. Answer it out of band; keep everything else in
  order (`connectUser` must precede the queries React fires).
- `ExileView` goes out as a plain map, losing its `name` and `id` (`JsonCodec` needs an adapter; then exile links are
  exact, CLIENT_PLAN 3).
- Prompt options only Playmat sent (`optionalTrigger`, `targetOutcome`, `queryType`): the client falls back on text;
  the optional-trigger headline and auto-target direction are lost. Stock `getAmount` and `playXMana` carry no
  options, so X amounts can't be cancelled.
- A call that times out (30 s) but succeeds on the server leaves an orphan (a table, say).
- `WebMatchOptions`/`WebTournamentOptions` go through `OptionsMapper` (player types as descriptions, emblem objects);
  `seed` and `localAi` are ignored.

## Servers

| Server | Port | Runs | Proxy jars from |
|---|---|---|---|
| beta.xmage.today | 17171 | 1.4.63V2 | launcher home `https://xmage.today/` |
| ymage.matoro.cc | 13370 | `ymage-project/mage`, labelled 1.4.63V2 (version a build timestamp) | launcher home `https://ymage-project.github.io/` (GitHub release `mage-full.zip`) |
| local test server | 17171 | the beta release, run by the gateway (`local: true`) | as beta |
| mage.xdhs.net | 17171 | `xenohedron/mage` tag `1.6.1-XDHS-r2` | not a target: a community's own server, no public launcher home |
| alpha-xmage.net | – | not answering (2026-12-23) | – |
| `/home/viv/magic` | 17171 | 1.4.63V2 build of 2026-11-17 (self-updating launcher) | fallback test server |

- Stock `connectUser` rejects any version whose major, minor, release or release tag ("V2") differs. Build time isn't
  compared.
- Forks keep the same label while their code differs (ymage and xenohedron's master both say 1.4.63V2). Build each
  server's jars from what it runs: a class or enum constant the jars lack fails deserialization mid-game.
- Anonymous login to beta works. Anonymous servers kick a second login with the same name from the same address, so a
  hosted gateway's players would share its address.
- Playmat's Java changed the serialVersionUID of `UserData`, `MatchOptions`, `GameEndView` and `GameOptions`: never
  put Playmat's jars in the proxy.
- `proxy/tools/XMageProbe.java` asks a server for its version without logging in:
  `javac --release 8 -cp "/home/viv/magic/xmage/mage-client/lib/*" XMageProbe.java`, then `java -cp
  ".:/home/viv/magic/xmage/mage-client/lib/*" XMageProbe <host> [port]`. It got no version from beta or XDHS
  (JBoss's failover hid the error behind a missing `org.jboss.mx.util.ObjectNameFactory`). Unresolved, and the
  gateway reads versions from launcher homes instead.
- In the session scratchpad (may be wiped): `cmp.git`, a bare repo comparing Playmat with upstream (refs `up`,
  `pm_first`, `xmage_1.4.63V2`; upstream's merge base with Playmat is 9203686e), and a Nexus clone with the split
  branch `proxy-only`. Both rebuild by fetching magefree/mage, arcanite24/playmat and Adamychen/xmage-nexus.

## Client calls by kind

- **Stock:**
  - Session: `ping`, `connectUser`, `connectSetUserData`, `disconnectSession`, `sendFeedback`, `authRegister`,
    `authSendTokenToEmail`, `authResetPassword`.
  - Catalog: `serverGetMainRoomId`, `getServerState`, `getGameTypes`, `getDraftCubes`.
  - Lobby: `roomGetAllTables`, `roomGetFinishedMatches`, `roomCreateTable`, `roomJoinTable`,
    `roomLeaveTableOrTournament`, `roomWatchTable`, `matchStart`, `tableRemove`, `deckSubmit`, `deckSave`,
    `roomGetUsers`, the chat calls.
  - Game: `gameJoin`, `matchQuit`, `gameWatchStart`/`Stop`, `sendPlayer*`, `replayStop`.
  - Events: the tournament and draft calls.
- **Proxy:** `getExpansionSets`, `getBasicLandSets`, `searchCards`, `lookupCards`, `deckValidate`, `serverInfo`, and
  the ones it answers itself (above). `chatSetIgnored` is a client-side list.
- **Gateway:** `gatewayServers`.
- **Gone on stock:** `gamePractice`, `gameWatchers` (polled, error caught), `gameEmote`, `deckImportFromUrl`,
  `deckImportSources`, and the 208 platform calls removed in the strip.

## Stock view gaps and fallbacks

Checked against the beta release's `mage-common` view classes with `javap` (2026-12-25, user: some "stock doesn't
send it" claims might be the proxy dropping fields). The proxy's `JsonCodec` writes every field of a view as is
(none are `transient`), except that `CardsView` and `ExileView` are `Map` subclasses, so `ExileView`'s `name` and `id`
are lost. A field can exist and still be left empty for some objects: check the runtime values in a game before
building on a field listed here as present.

- `controllerId`: permanents use the battlefield they're on. Stack objects have no stock source (1.4.63's
  `CardView`/`StackAbilityView`); the client infers them in `core/game/stackControllers.ts`.
- `ownerId`: the zone's player. `cardId`: use `id`. `backFace`: `transformed` and `secondCardFace`. Stock leaves
  `secondCardFace` empty for DFC spells on the stack.
- Room doors (`roomLeftDoor`… on PermanentView): done in the proxy (`RoomDoors`), read from stock's name, which
  holds only the unlocked doors. Stock's master enters a cast Room with both doors locked (XMage #15651, fix PR
  #15704 open; the beta release has the bug, ymage's doesn't), and its locked-Room permanent has an empty name.
- `GameView.events`: VFX (damage, counters, zone moves) from diffing successive views, or none.
- `GameView.daytime`: hide the badge. `attackOption`/`rangeOfInfluence`: from the table options.
- `PlayerView.libraryCards`: the submitted deck minus visible cards. A visible top card comes in `PlayerView.topCard`
  (the client reads it).
- `RevealedView` has only `name` and `cards`, no owner. Every stock `CardView` has a `zone` field, which
  `core/game/revealedHand.ts` checks: whether revealed hand cards carry `HAND` is unchecked (CLIENT_PLAN 22).
- `GameEndView.opponentDecks` and the technical-error note, `UsersView` avatar: hidden.
- Stock data the client has but never reads (face-down kinds, mutate, every player's skip state, ratings,
  draft suggestions, five callbacks): CLIENT_PLAN, "Stock data the client never reads".
- Between `xmage_1.4.63V2` and upstream master at Playmat's fork point only enum values changed (`SubType.REEF`,
  `SpellAbilityCastMode.MIRACLE`): keep wire enums open strings.

What to report upstream to XMage is in CLIENT_PLAN, "To report".
