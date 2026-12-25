# Playmage

A web client for [XMage](https://github.com/magefree/mage), the open-source Magic: The Gathering rules engine. A hobby
project, not affiliated with Wizards of the Coast.

Playmage started as the web client of [Playmat](https://github.com/arcanite24/playmat), an XMage fork with its own
server and platform. Playmat's server side and platform features are gone; the client remains, with a redesigned
battlefield, stack and card zoom and many changes to how much of the game it plays for you: auto-pay, saved answers per
deck, stops and more.

It plays on stock XMage servers through a proxy ([`proxy/`](proxy/README.md)) that speaks XMage's protocol for the
browser, built against the server's own release. The gateway ([`gateway/`](gateway/README.md)) runs one proxy per
listed server and gives the client one address for all of them: sign in once, and the lobby lists every server's
tables.

Every line of this fork was written by an AI (Claude). Its maintainer plays it, checks what it does and spot-checks
design choices, but doesn't review the code line by line.

## Working on it

Requirements: the Node.js version in [`client/.nvmrc`](client/.nvmrc).

```bash
cd client
npm ci
npm run dev        # http://localhost:5173
```

To play, the client needs the gateway running (Node 24, `java` 17 or later, Maven): `npm ci && npm start` in
`gateway/`. Its first start downloads and builds for a while; then sign in with the server field's default,
`ws://localhost:8787`, a local test server of XMage's beta release.

Checks, from `client`:

```bash
npx tsc -b
npx vitest run
npx eslint . --max-warnings 0
node scripts/check-accessibility.mjs
```

The client's guide, [client/README.md](client/README.md), covers its architecture and tests. The working plans are in
[`docs/`](docs/): [XMAGE_PLAN.md](docs/XMAGE_PLAN.md) for the servers, proxy and gateway, and
[CLIENT_PLAN.md](docs/CLIENT_PLAN.md) for the client.

## Credits

XMage and the many people who have built it since 2010 wrote the rules engine, the card implementations and the AI.
Playmat's authors wrote the client this one grew from. Card pictures and data come from [Scryfall](https://scryfall.com).

Released under the [MIT License](LICENSE.txt), like XMage and Playmat.

Playmage is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions
of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
