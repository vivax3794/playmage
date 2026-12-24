# Playmage

A web client for [XMage](https://github.com/magefree/mage), the open-source Magic: The Gathering rules engine. A hobby
project, not affiliated with Wizards of the Coast.

Playmage started as the web client of [Playmat](https://github.com/arcanite24/playmat), an XMage fork with its own
server and platform. Playmat's server side and platform features are gone; the client remains, with a redesigned
battlefield, stack and card zoom and many changes to how much of the game it plays for you: auto-pay, saved answers per
deck, stops and more.

It plays on stock XMage servers through a proxy ([`proxy/`](proxy/README.md)) that speaks XMage's protocol for the
browser, built against the server's own release. A gateway that runs one proxy per listed server and gives the
client one address is next.

Every line of this fork was written by an AI (Claude). Its maintainer plays it, checks what it does and spot-checks
design choices, but doesn't review the code line by line.

## Working on it

Requirements: the Node.js version in [`Mage.Web.Client/.nvmrc`](Mage.Web.Client/.nvmrc).

```bash
cd Mage.Web.Client
npm ci
npm run dev        # http://localhost:5173
```

Checks, from `Mage.Web.Client`:

```bash
npx tsc -b
npx vitest run
npx eslint . --max-warnings 0
node scripts/check-accessibility.mjs
```

The client's guide, [Mage.Web.Client/README.md](Mage.Web.Client/README.md), covers its architecture and tests.

## Credits

XMage and the many people who have built it since 2010 wrote the rules engine, the card implementations and the AI.
Playmat's authors wrote the client this one grew from. Card pictures and data come from [Scryfall](https://scryfall.com).

Released under the [MIT License](LICENSE.txt), like XMage and Playmat.

Playmage is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions
of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
