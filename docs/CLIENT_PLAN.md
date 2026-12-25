# Playmage client — working notes

Client UI work for Playmage, an XMage web client grown from Playmat's. The repo is
jj, on the user's GitHub; the client is `client/`. Its battlefield, stack and zoom are redesigned. The servers,
proxy and gateway are in `XMAGE_PLAN.md`. Playmat's server side was removed on 2026-12-23 and is readable at the
bookmark `playmat-client`.

## Working rules

- **No server code of our own.** Server bugs go in "To report" below. Server config may be used, not committed.
- **Commits** as in `../CLAUDE.md`. Fold a fix with `jj squash --into <id> <paths> --use-destination-message`
  (without the flag jj opens an editor and hangs).
- **Saved answers:** every per-deck auto answer is visible and removable in the deck's Saved answers dialog, and gated
  by an in-game setting that Full Control turns off (`AUTOMATION_KEYS`).
- **No card-specific special-casing** (no card names; rules text read only for structure, e.g. "When/Whenever/At").
- **Every change:** UI text in the English catalogs, tests, screenshots checked before handing over. Then pause for
  the user's review. The user reports anything broken during play; no lists of pending checks.
- **Every server build:** stock XMage releases and forks (beta, ymage) differ in details. Anything that depends on a
  server action or wording must hold on each, or degrade gracefully.
- **The proxy is ours** (user, 2026-12-25). Before working around something missing in the client, check whether the
  proxy can supply it: it sees every view, callback and deck that passes through, has its own card database for its
  server, and can change what it sends. Only what stock's engine never tells a client (an ability's outcome, a stack
  object's controller) is a real gap.

## Environment and tools

- Node, checks, the sandbox and gateways: `../CLAUDE.md`.
- **Board scenarios** (`core/headless/boardScenarios.ts`, grouped in `SCENARIO_TOPICS`): the 29 captures in
  `src/app/dev/captures/<id>.json` are played on a stock test server through its cheats (XMAGE_PLAN step 4,
  "Scenarios"): the board, an optional question, and the lookups for other players' permanents as `printings`.
  Viewed at `/dev/capture?id=&step=`; `captures.test.tsx` draws every capture and zooms every object. Steps: `add`,
  `cast` with `ability`/`targets`, `activate`, `resolve`, `until: '<headline>'`, `capture`. Stock lists new tokens
  first, so a name-based target picks the newest of that name.
  - A placeholder `.claude/.cc-writes` sits in the captures folder (sandbox): never delete or commit it.
- **Screenshots:** `node scripts/shot.mjs <path> <out.png> [--size WxH] [--wait ms] [--click sel]… [--hover sel]
  [--force]` (sandbox off; `CHROMIUM=/etc/profiles/per-user/viv/bin/chromium` if `chromium` isn't on the PATH). It
  starts and stops vite itself. Selectors are Playwright's (`role=tab[name="Looks"]`, `text=See the board`). For
  several shots, timed frames or a live server, write a one-off Playwright script in the scratchpad. Collector
  numbers: `api.scryfall.com/cards/named?exact=…&set=…`.
- About and the readme say the client is written entirely by AI (user's wish).

## Open work

Board and cards:
1. **Zones (F)**, by current state: lands bottom left; artifacts and enchantments (mana rocks too) bottom right;
   creatures in the middle; walkers, battles and Sagas in a right-hand column only while present. Priority: creature >
   walker/battle/saga > land > artifact/enchantment (animated lands must read as creatures). The busy board shows the
   need: creatures shrink while the opponent's half sits empty (rows don't share space), and the battle sits in the
   creature row. Assess the layout code's cost before building.
2. **Battle side:** a battle sits on its protector's side, as on Arena, with a display option for its controller's
   side. With the zones work: it moves a permanent to another player's board.
3. **Exile groups and tucking** (rules under "Exile" in the reference): cards tucked under their source, and
   the exile viewer split by group ("held by X" / "held together"). Start in the proxy: send `ExileView`'s name and
   id (below). The id is a random UUID per source and incarnation; the name, from XMage's
   `CardUtil.createObjectRelatedWindowTitle`, is the source's name, the start of its object id and its zone-change
   count (`Oblivion Ring [a1b] [2]`), so it matches a permanent on the board without inferring links at exile time.
   Check the names on effects that don't use that helper. Dev scene first.
4. **Cards playable from other zones:** a gap from the hand, a look per kind (exile, graveyard, library top,
   sideboard), an option to show a castable commander there, the opponent's inferable castables. Graveyard abilities
   (unearth, embalm) should already show: verify with a scene. Check with screenshots before changing.
5. **Attachment stacks:** click a permanent with auras/equipment on it for a popup of its cards, to pick from when
   targeting or just to look through; pull a source or target attachment out of its stack like a targeted permanent
   out of its pile.
6. **Token copy look too strong** (user, 2026-12-25): the translucent, paler image with a cold edge glow
   (`PermanentStack.module.css`, "a token copy") stands out too much; tone it down so it still reads as a copy.
   Check with `/dev/board` (busy board) screenshots.
7. **Other mode in the zoom:** a keybind that switches to the card's other face or reading. A DFC swaps to its other
   face with that face's rules panel; aftermath turns 90° to read its bottom half; a flip card turns 180°.
8. **Pile identity as a whitelist** (user, 2026-12-25): `stackSignature` (`app/match/boardModel.ts:51`) keys a pile
   on a few listed fields (name, token, power/toughness, counters, tapped, sick, copy) and ignores everything else,
   so permanents that differ in gained abilities, types, colours, rules text, face-down or transformed state still
   pile. Turn it around: compare the whole `PermanentView` and list only the differences allowed (ids, printing: set
   code, card number, image), so a new or missed field splits piles rather than hiding a difference. Test with
   permanents that differ in one field each, and run it over every capture to see which piles split.
9. **Blockers and piles.** A creature that blocks stays grouped with its identical untapped neighbours, so picking
   the blocker you mean (to target it, or to read which attacker it blocks) is hard: pull blockers out of their pile
   during combat, as targeted permanents and tapped ones already are. Declaring blocks from a pile (user,
   2026-12-24): stock spreads piles out while blocking, which works for small piles and not for big ones. The cases:
   the whole pile blocks one attacker; three of them block three different attackers; 50 tokens each block one of
   the opponent's 50. Design for all three before building (say, drag a count from the pile onto an attacker, and a
   "one each" drop onto a pile of attackers: a client-side shorthand that sends the clicks, gated like other
   automations). Dev scene with big piles on both sides first.
10. **Multi-target and modal spells look messy** (user, 2026-12-25): review how both show, on the stack, in the zoom
    and while choosing targets or modes. Shoot scenes first (a spell with several targets, a modal spell with several
    modes chosen, each with targets) and list what reads badly before changing anything.
11. **Drop the "Resolving next" label** (user, 2026-12-25) on the stack's next object (`StackZone.tsx`, `.next`): its
    place at the bottom of the column already says so. Keep ", resolves next" in the aria label for screen readers.
12. **Commander scenes** (user, 2026-12-25): every capture is a two-player game without a command zone. Stock cheats
    can put cards in either player's command zone. Scenes, each in 1v1 and four-player free-for-all against the AI:
    - commanders in the command zone, one with tax after a recast, partners and a background;
    - commander damage from several commanders to one player, and one close to lethal;
    - four busy boards at once (tokens, walkers, auras), to see how the opponents' halves shrink;
    - the monarch, the initiative and a dungeon, emblems, and an eliminated player's seat;
    - a stack in a four-player game: triggers from several players, targets on several boards.
    Shoot each at desktop and tablet sizes and list what reads badly before changing anything. The user has layout
    notes from a local Commander game (2026-12-25): ask for them before starting.

Items 9, 10 and 12 need scenes shot from what stock sends: build the stock scenario runner (XMAGE_PLAN step 4) first.

Playing:
13. **Mulligan bottom cards** in one panel, like scry (pick the cards, then their order). Stock asks which cards to put
    on the bottom after every mulligan, before asking keep-or-mulligan again: fold that into the keep screen so the
    decisions come in a sensible order. While still mulliganing, answer the bottom question with any cards (they are
    shuffled away anyway) and go straight to the keep question; only the final keep asks which cards go to the
    bottom. Find the exact prompt sequence in stock's `GameImpl` mulligan code first.
14. **Per-deck settings** (2.1): a deck's overrides over the global settings, a "This deck / Global" switch with
    per-field reset; the values sent at game start must be the deck's. Per-deck stops come with it: "always stop at
    this step", and an Omnath-style "tap all lands here". Known gap it covers: a stop the player sets is still passed
    when auto-pass sees nothing to do.
15. **"Resolve to here"** on a stack object (low priority): pass while it's on the stack; stop when it's on top, gone,
    or an opponent's spell or activated ability lands above it.
16. **Mana available** (player panel) misses or miscounts complex sources often. Base it on the auto-pay planner's
    view of the sources instead of a per-permanent count.
17. **"Would be summoning sick"** in the zoom for a non-creature permanent that entered this turn (it is sick if it
    becomes a creature), if the view exposes when it entered or a sick flag on non-creatures.
18. **Chat apart from the game log** (user, 2026-12-24): the log mixes chat lines in (`core/game/gameLog.ts`, kind
    `chat`); chat gets its own panel or tab. XMage players chat a lot: a new message with the chat closed needs an
    unread mark at least.
19. **Opponent's rollback request:** check that "X wants to roll back to the start of turn N" looks right when it
    comes from the opponent (our side sends `ROLLBACK_TURNS` from the game menu).
20. **Sideboarding needs a real rework** (user, 2026-12-24). Start by playing a best of three and listing what gets in
    the way; stock asks for the deck again (SIDEBOARD, then `deckSubmit`) between games.
21. **Copy the game log** to the clipboard (user, 2026-12-24): the whole game as plain text, a line per entry with
    its turn and step, for sharing or for a log review.
22. **Revealed hand cards on stock** (user, 2026-12-24): after a hand reveal (Thoughtseize and the like) the
    opponent's revealed cards no longer stay shown in their hand. `core/game/revealedHand.ts` keeps only cards marked
    `ownerId` and `zone: 'HAND'`. Stock's `CardView` has `zone` but no `ownerId`: first log what a stock reveal
    sends (the zone may already be `HAND`, which leaves only the owner to work out). Infer the rest:
    a reveal group whose cards are in no public zone, number at most the player's hand count and aren't ours is that
    player's hand, or part of it (the reveal's name and the log say whose). Check what stock's ids for an opponent's
    hidden cards do across updates first.
23. **Revisit the mechanics help** (user, 2026-12-25): the zoom's Mechanics box and the line-kind help in the card
    detail come from `core/game/glossary.ts`, about 120 hand-written explanations from Playmat, in the same voice as
    the removed How to play guide. Players here know Magic. Ask for the user's notes first. The aim (user): source
    the texts from something authoritative instead of writing them. The Comprehensive Rules text file (each release
    on Wizards' rules page) defines every keyword ability in 702 and keyword action in 701, and has a glossary: parse
    it by rule number, show a term's first subrule and link to the rest, and update with each set's rules. Printed
    reminder text (Scryfall's `printed_text`, MTGJSON) is friendlier where a mechanic has one. Scryfall's keyword
    catalogs list the names to look for. Nothing in the box should be our own wording.

Proxy instead of workaround (see "The proxy is ours"):
- **Exile zones:** a `JsonCodec` adapter for `ExileView` (a `Map` subclass, so Gson drops its `name` and `id`): send
  `{name, id, cards}`. Unblocks item 3.
- **Opponents' printings:** the client looks up every opponent's non-token permanent with `lookupCards`, because stock
  sends `original` only for your own permanents and tokens. The proxy can fill `original` from its card database by
  set and number as it writes the view, and the client's lookups and their wait go.
- **State diffs:** the proxy answers `setCapabilities` with none, so every update is a whole `GameView`. Playmat's
  bridge sent diffs (`StateDiff.java` at `playmat-client`); porting it to the proxy cuts what each update costs, which
  matters for the long-stack slowness (small checks).
- **`ping` out of band** (XMAGE_PLAN, "Protocol, still open").
- To weigh, client or proxy: the library's contents from the submitted deck (the proxy sees the deck go through);
  VFX events from diffing views. Room door state: done in the proxy, from the name.
- Out of the proxy's reach (Playmat patched XMage's engine for them): `optionalTrigger` and `targetOutcome` on
  prompts (Playmat's `HumanPlayer`), a stack object's controller, a trigger's cause. These go upstream.

Stock data the client never reads (2026-12-25: stock's view fields from `javap` on the beta release's `mage-common`,
grepped in the client outside `generated/` and tests; Playmat's server sent these too, its client just didn't use
them). Check the runtime values in a game before building on one:
- **Face-down kinds and mutate:** `PermanentView.manifested`, `cloaked`, `disguised` (only `morphed` is read),
  `mutated` and `mutateView` (the cards under a mutated creature). The zoom could say which kind of face-down a
  permanent is and list a mutate stack's cards, as an attachment popup would (item 5).
- **Pairing and banding:** `CardView.pairedCard` and `bandedCards`. Soulbond pairs could be drawn linked.
- **Every player's skip state:** `PlayerView.passedTurn`, `passedUntilEndOfTurn`, `passedUntilNextMain`,
  `passedUntilStackResolved`, `passedAllTurns`, `passedUntilEndStepBeforeMyTurn`. Shows that an opponent is
  skipping (stock's client shows it), and our own active skip, which answers the small check on the pass menu.
- **Clocks:** `GameView.priorityTime` and `bufferTime`, `PlayerView.bufferTimeLeft` (only `priorityTimeLeftSecs`
  is read): a table with a time limit could show each player's buffer.
- **Designations:** `PlayerView.designationNames` (the city's blessing and the like; `monarch` and `initiative` are
  read). Belongs with the Commander scenes (item 12).
- **Lobby and events:** `UsersView` match and tournament history, quit ratios, ratings and ping (the player list
  shows none); `SeatView` ratings; `TableView.additionalInfoFull` and `createTime`; `RoomUsersView` server load
  (active games, threads, the limit); `MatchView.startTime` and `replayAvailable`; `TournamentView` times;
  `TournamentGameView.roundNum`.
- **Drafting:** `DraftPickView.pickSuggests` (the server's suggested picks), `DraftView.isCube`.
- **Callbacks with no handler:** `VIEW_SIDEBOARD` and `VIEW_LIMITED_DECK` (for the sideboarding rework, item 20),
  `JOINED_TABLE`, `GAME_REDRAW_GUI`, `REPLAY_GAME`. Find when stock sends each.
- Smaller: `UserRequestMessage.relatedUserName`, `ChatMessage.soundToPlay`, `CardView.canAttack` (`canBlock` is
  read), `inViewerOnly`, `GameView.myHelperEmblems`, `PlayerView.helperCards`, `GameView.totalErrorsCount`.

Small checks:
- Readme: a line saying `git clone --depth 1` skips the 1.4 GB of XMage and Playmat history (offered, not answered).
- In-app text (reader test 2026-12-24): nothing says what stops the server's skips in the pass menu (Pass to end of
  turn, next turn, my next turn); the crown and the gold legendary name may have no tooltip.
- Long stacks resolve slowly (user, 2026-12-24: 169 copy triggers vs the AI, with Resolve my spells right away).
  Each copy is a pass, the AI's priority, a whole new game state and a redraw (and maybe a pacing hold, up to
  2.6 s, `core/game/pacing.ts`). Measure first: time the pass, the AI's answer and the next state at the gateway,
  and the redraw in the client. Then decide (skip holds while following a stack, lighter redraws, or nothing if the
  AI is the cost). Repro: 13 Echoes of Eternity on the battlefield (casting three gets there), then any colorless
  spell gives 169 copies; on the local test server the cheats set that up without a game. Part of it is the
  client's (user: "clearly chugging" with every token in one pile): `PermanentStack.tsx` draws every member of a
  pile as a full `PlacedCard` and caps only the fan offset (`fanSteps`), so a pile of 150 is 150 full cards, nearly
  all hidden, redrawn with every state. Draw only the fanned members and the top card; keep the rest reachable for
  targeting (the batch bar, the pile's count) without a card each.
- The Host dialog's Advanced "Seed" field is Playmat's: the proxy's `OptionsMapper` ignores `seed`. Remove it
  (`TableAdvanced.seed`, `parseSeed`, `WebMatchOptions.seed`).
- An opponent's O-Ring drew stacked over their Serra Angel in an old dev fixture: check real games don't do it.
- In `saga-creatures`, Summon: Shiva (put directly, lore 1) ends in the graveyard: maybe an XMage bug.
- Spawn tokens once failed to pile, looking like different printings despite a chosen token picture (maybe HMR).
  Re-check in a fresh game (`styledToken` keys pictures by token name).
- Scenario test for the planeswalker beam: a walker's targeted ability (every ability named "Ability", source in
  `sourceCard`) draws a beam from the walker (`walkerOf`, `match/vfxEvents.ts`). Not seen live.

Ideas, parked:
- Per-deck tap order (3.2): the planner covers it; only niche preferences left.
- Deck builder "tap tester": pick sources and a cost, see how auto-pay pays.
- A soft "auto-pay can't pay this" hint on castable cards the planner can't pay (never dim or block).
- Tap preview for activated abilities; cost reductions in the preview.
- Arena-style board-aware stops (stop in upkeep when something cares about draws and there's an instant-speed play;
  mana-keeping effects). A lot of special casing; maybe not worth it.
- Looks with the battlefield in view: a live table preview beside the Looks tab, so a choice shows in place.
- A display option to draw every card as one printing (say its newest), for the same card looks from game to game.

## Done

Commits are titled "web client: …" in `jj log`. By area:
- **Auto-pay:** whole-payment planner (`core/game/manaPlan.ts`, `manaOptions.ts`, `autoPayPlan.ts`) checked against
  183 Arena payments; tap preview in copper; saved restricted-mana answers (facts per source + spell + casting or
  activating) with trials; sacrifice sources (Spawn, Scion, Treasure, tapped ones) last, behind a setting.
- **Triggers:** one trigger-order panel; per-deck trigger order, saved and edited in Saved answers with the triggers
  seen; Full Control also asks for identical triggers; "pick among identical" removed for good (it missed real
  differences; the server orders identical triggers).
- **Other prompts:** "Remember answer" on replacement-effect choices; scry, surveil and any-order piles in one panel;
  card picker stays open between toggles; a stale zoom closes when a choice opens.
- **Passing:** Resolve stack on the client (Arena's Resolve all), handed to the server's pass-until-resolved while it
  runs, as a button; arms for a new stack of the player's own triggers; auto-pass stops for instant-speed plays and
  for mana abilities that answer the stack, and for sacrifice-cost mana in combat once creatures attack. Stops are
  drawn between steps (a stop is the end of a step, with an empty stack: the server applies step stops only then;
  triggers always ask): dots on a rail between the ladder's steps, "Upkeep → Draw" rows in Settings › Stops; defaults
  stop at both players' mains and combat. The ladder mirrors both turns' stops (theirs left, yours right; a setting
  turns it back to one turn); a spectator's ladder has no stops.
- **Stack controllers on stock** (`core/game/stackControllers.ts`): stock's stack objects carry no controller, so it
  is inferred as each view arrives (an ability's source permanent → that battlefield's player; a spell the player
  cast or held → the player; else the opponent in two-player games), copies included. Resolve stack, the auto-resolve
  of your own triggers and the X default rely on it.
- **Battlefield:** compact face (art, name, colour rim, P/T); identical permanents pile (any size, tapped apart,
  printings together); a legendary permanent's name in gold with a crown; a moon for summoning sickness; corner boxes
  for loyalty, defense and Saga chapter; battles and Rooms sideways, flip cards showing the half in play; the shown
  stack item pulls its targets and source out of their piles; the active player's frame under the rows.
- **Zoom:** the scan untouched with the rules always beside it, changes marked against the printing (opponents'
  printings looked up); notes kept on screen; condition hints ticked or crossed; face-down as a card back; sideways and
  flipped cards turned readable; split cards' rules half by half; hold a key (Alt) to zoom. A stack item zooms as
  what it comes from (the source permanent as it is now, else the printed card), its modes and targets among the
  facts; for an ability the rules panel, hints and mechanics are the ability alone, labelled triggered/activated;
  only an ability with no source card shows our face. "X = n" from the server's X icon. A source that left the
  battlefield (sacrificed) zooms as its printing. Any card that left the battlefield this turn zooms with "As it left
  the battlefield: P/T, damage, counters, X" from the session's `lastKnown` memory (numbers only, never features).
- **Stack:** a top-anchored column; abilities and chosen modes on our face with the source's art; a cast split half,
  Room door or aftermath half as its half of the scan; Adventure/Omen spells as StoryCard; arrows to visible name bars.
- **Lobby and sign-in** (XMAGE_PLAN status): several servers at once; one table list with server badges and each
  server's state; per-server Host a table, lobby chat and players, Events, History and games. Decks checked on the
  table's server before joining or hosting (`app/decks/deckCheck.ts`; an AI's illegal deck gives way to the host's),
  and in the builder on a server picked beside the format.
- **Dev:** `/dev` index, `/dev/capture`, `/dev/board`, `/dev/combat`, `/dev/saved-answers`.

## Design rules (agreed with the user)

1. Show all the server's data somewhere (at least the zoom's boxes) before special-casing any of it.
2. Never draw text onto a scan as if printed. No generated full cards for things with a scan.
3. Zoom: the untouched scan, a P/T or loyalty sticker, and an always-shown rules panel with changes marked.
4. One rules-text formatter everywhere. A `<br>` in a rule is a mode only after a line ending in a dash or with a bullet.
5. Board state isn't a change: XMage's `info` lines (`PermanentImpl.getRules`, mostly `<font color = 'blue'>`, or
   "Protected by", "Paired with", "Haunting", "Haunted by") are shown in a hint box, not diffed.
6. One number in the corner box (P/T, loyalty, defense, Saga chapter as a Roman numeral); badges for the rest. A walker
   that is a creature shows loyalty beside its P/T.
7. Battlefield face: card-shaped and art-led, details in the zoom (user: "a nice mix of Arena and paper").
8. Copies get the ethereal look and a Copy mark, no diff; token-tokens keep their art.
9. **Cards are drawn as the card; only effects get our face.** Paper test: would you put the card down ("I'm casting
   this") or point at a permanent ("this trigger")? A split half or Room door on the stack is its half of the scan
   turned; Ribbons its half with black side bands; Cut, a cast flip card and a cast battle the plain upright card.
   Exception: Adventure/Omen spells (StoryCard), since the full card belongs on the stack when the main card was cast.
10. Orientation: the zoom shows whatever is readable; hand, piles and dialogs a plain upright card; the battlefield
    whatever communicates best (battle fronts and Rooms sideways; tap adds 90°, flip 180°, so a tapped battle stands).
11. A Room on the battlefield: sideways, each door marked locked or unlocked on our overlay, never on the scan.
12. Auto-pass: when unsure, stop. Full Control is for moments the player sees coming.
    Automations: we expose more of them than Arena (one setting each), and the work is making each as smart and as
    wide in scope as Arena's version (your own ETB triggers resolve like your spells). Wanting to respond to your own
    spell or trigger is a Full Control moment; a deck built around doing it often turns the automation off in its
    per-deck settings (item 14).
13. Piles: only truly identical permanents pile (same card or token, tapped, sick, copy, counters); damaged or with
    attachments stays alone. Badge is just ×n; a pile fans at most 4. (Item 8 tightens "identical".)

Effects (user: "a special effect on mill is clarity, a special effect on lightning bolt is fan service"):

14. An effect shows what happened in the game: damage landing, a spell resolving, cards milled. Never decoration for a
    particular card: nothing keyed to a card's name.
15. Effects come from what the server reports (zone changes, damage, the stack), and must be right in the awkward
    cases (countered, fizzled, copied, an ability named "Ability"). When we can't tell, no effect.
16. Effects never delay or cover a decision or game information, and each kind has a setting to turn it off.

Looks ("customization", not "cosmetics"):

17. A look is a local display preference, like XMage's own custom background image: it changes how this client draws
    the game and is never sent anywhere. A cosmetic's point is showing others, so one only nobody else sees earns a
    place only by shaping your own play area (user: "the playmat is such a big part of the play area that changing its
    color … is a fine client side feature").
18. Looks cover what sits at a real table but isn't part of the game: sleeves (card backs are sleeves) and the playmat.
    One table look for every seat: one cloth, the opponents' half a shade or another cloth, one print across both.
    Game marks (attack arrows, hit effects, the end-of-game result) have one look; no per-player colours or stamps.
19. Who a player is comes from the server and is drawn as the server sends it: name, XMage avatar id, flag. No local
    avatars, plate frames, commander frames, titles, pets or emotes, for us or for opponents.
20. Nothing a printing already gives: card art, basic land art, token art.
21. Where the server says nothing (opponents' sleeves), one local choice applies to every opponent.

## Reference: what the servers do

Auto-pay and mana:
- Planner objective (user's "least potential mana lost"), lexicographic on the end state: pays; most untapped
  potential mana left (hand-needed colours > other unrestricted > restricted); most floating mana; then per-ability
  order (plain < utility < sacrifice). Unknown restricted abilities are assumed to pay, tried first; a failed trial
  cancels the cast, is saved, and the player recasts.
- Arena (`autoTapSolution` from the user's Player.log): never wastes; one exact source beats several; plain lands before
  utility lands; sacrifice sources only when nothing else pays.
- Servers send no conditional-mana metadata, only rules text and `basicManaAbilities`. XMage's
  `ManaUtil.tryToAutoPay` gives up on any non-basic mana ability, so Temple-like lands always ask the player.
- Cancel mid-payment rolls back the whole cast (`ManaCostsImpl` bookmark). Undo tap works only at priority.
  Restricted pool mode auto-spends only when the pool holds one kind of mana.
- Known gaps (fix only on an observed bad payment): mana abilities with a mana cost (Signets, Prismatic Lens) read as
  free, filter lands refused; extra-mana effects (Forsaken Monument, Mana Reflection) not modelled. Improvise, convoke
  and delve: mana sources first, edge cases by hand.
- Mana abilities with a cost beyond a tap count for auto-pass only while the stack is non-empty and at the opponent's
  end step.

Prompts:
- Replacement choice: `specialEnabled`, "Remember answer"; `#key` saves it.
- Scry: one bottom multi-select, then "card ORDER to put on the TOP/BOTTOM of your library (last one chosen will be
  topmost/bottommost)" one card at a time; the same loop serves every "any order" effect.
- Trigger order: stack abilities are `AbilityView`s named "Ability"; the source is in `sourceName`/`sourceCard`.
  `TRIGGER_AUTO_ORDER_NAME_*` compares `getRule(sourceName)`. Stack abilities have no `controllerId`.
- `stopOnStackNewObjects` only affects F10 (pass until resolved); forced on while Resolve runs.

Cards and permanents:
- `original` (printing) comes for own permanents and all tokens, not opponents' non-tokens: the client looks those up
  with `api.lookupCards` (`useCardInfoStore`, keyed `SET:number`) until the proxy fills them in (Open work). Token `original` has no `rules`. Lookup wording
  matches in-game wording; for a Room it returns the whole card with both doors' split fields.
- `rules`: one line per ability, then `<br/><hintstart/>` + hints, info lines, restrict/require icons.
- `copy` for Clones and token copies, which carry the copied card's printing.
- Status (goaded, suspected, monstrous, renowned, saddled) only as rule/hint lines.
- Split, aftermath, Room, Adventure cards: `leftSplit*`/`rightSplit*` (name, rules, costs, type line); Adventures add
  `rightSplitSpellType`. `rotate`: split cards in hand/graveyard (not aftermath), Rooms in hand, split/Room halves on
  the stack, planes as a source; never battles or permanents. Cast half `artRect`: SPLIT_LEFT/RIGHT,
  AFTERMATH_TOP/BOTTOM, RETRO on old printings (then match Scryfall face names).
- Room permanent: `rotate: false`; `roomLeftDoor`/`roomRightDoor`, `roomLeftUnlocked`/`roomRightUnlocked` (null face
  down; the proxy adds them on stock, from the name); rules hold only unlocked doors plus unlock abilities; name is the
  unlocked halves. Unlocking is a special action (no stack); only "when you unlock this door" triggers use it. An
  ability's `sourceCard` for a Room is the whole Room with both doors' rules merged.
- Flip cards: `flipCard`, `alternateName`, permanent `flipped`; same picture, turned 180°.
- Battles: only `cardTypes` says BATTLE; a back face has `backFace: true` and is portrait. DFC face: `backFace`.
- Scryfall `art_crop`: split, aftermath (~60/40) and Room cards have both halves side by side, first half left (APC
  Fire // Ice too); battles wide; flip cards the upright half left, the flipped half right; Sagas, Classes, Cases tall.
- Not possible client-only: a hand card's current cost (the server sends the printed cost).
- Off-zone playables: the server sends only the player's own playable ids.
- Deck validation: a server in test mode skips it entirely, and the proxy checks every seat and submitted deck in
  its place (XMAGE_PLAN, "How the proxy works"); commanders live in the deck's sideboard.

Exile:
- `view.exiles` is one map per exile zone (per linking source), plus the main zone. The JSON drops the zone's
  `name`/`id` (XMAGE_PLAN, proxy); ZONE events carry no source.
- Stack abilities name what their effects point at even without targeting ("Related objects", `StackAbilityView`),
  so O-Ring's enter and leave abilities both name the card.
- Tucking rule (user): a card is tucked under X only when it's in its own exile group and X's text refers back ("exiled
  with", "the exiled card", "until", "for as long as"). Plain removal goes to the main zone and never tucks; a group
  mixing sources is the main zone. The link comes from the exile zone's name once the proxy sends it (item 3).
  Fallback where a name doesn't match a permanent: infer it at exile time from the resolving ability of permanent
  X whose targets or related objects included the card (kept per game, lost on reload).

Paper and Arena orientation research:
- The CR fixes orientation only for tap (701.26) and flip (710.1; MTR 3.14). Printed landscape: battle fronts (all MOM
  Sieges), planes, whole split cards, Rooms. Aftermath: top upright, bottom sideways.
- Arena: battles horizontal on the battlefield, in hand-examine and deck views, vertical in browsers (scry); on the
  protector's side.

## To report (XMage, not fix)

- No view carries a stack object's controller or a triggered ability's cause (a Room's door state the proxy reads
  from its name):
  `TriggeredAbility.getTriggerEvent()` has the object it's about (the creature that died for "whenever another
  creature dies"), but `StackAbilityView` doesn't send it. With its id the client could mark the cause like a target,
  as Arena does, and show its last-known values.
- Info lines are flattened into `rules` with no marker.
- Missing info lines on the stack. An ability that counts on its source's last known information (Engineered
  Explosives, sacrificed as its cost: "the number of charge counters on it") should carry the number as an info
  line; the view only has the card in its new zone, with no counters. A spell or ability cast with X should show the
  X paid (Arena adds a blue `X=…` to the rules text); today it's only an icon's text.

Upstream ideas:
- Mana narrowing: for `ConditionalMana` abilities, evaluate `apply(...)` against the ability being paid and drop those
  that can't pay, before asking the player. Would fix Temple-like prompts for everyone.
- `stopOnStackNewObjects`: cancel pass-until-resolved only for an opponent's spell or activated ability.
- An engine-side whole-payment answer like Arena's `autoTapSolution`.

## Test deck

The deck the fork started from (Echoes of Eternity, Glaring Fleshraker, Eldrazi Temple). Eldrazi Temple is banned in
Historic: test where it's legal or swap in Wastes.

```
4 Echoes of Eternity
4 Glaring Fleshraker
4 Idol of False Gods
4 Kozilek's Command
4 Warping Wail
4 Thought-Knot Seer
4 Worn Powerstone
2 Forsaken Monument
2 Ornithopter
2 Null Elemental Blast
2 Zuko's Exile
4 Eldrazi Temple
4 Adventurer's Inn
4 Crystal Grotto
4 Radiant Fountain
4 Tomb of the Spirit Dragon
2 Roadside Reliquary
2 Spawning Bed
```

Motivating trigger case: with Fleshraker #1 and Echoes out, cast Fleshraker #2; Echoes' copy trigger should resolve
before Fleshraker #1's Spawn triggers, so the token copy is there when the Spawn enter.
