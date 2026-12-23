# Where the proxy comes from

## Nexus

`Mage.Proxy` from [xmage-nexus](https://github.com/Adamychen/xmage-nexus), MIT (`LICENSE.txt`, the licence Nexus
ships), at `6a8943e5` (2026-12-22). Its history is part of ours: the commit "proxy: import Nexus's Mage.Proxy with
its history" merges `git subtree split --prefix=Mage.Proxy` of that commit (split tip `f6cab79e`) into `proxy/`.

Taking later Nexus changes, in a Nexus clone and then here (sandbox off, from the repo root):

```sh
git subtree split --prefix=Mage.Proxy -b proxy-only <nexus commit>
git subtree pull --prefix=proxy <path to the Nexus clone> proxy-only
```

The split walks Nexus's whole history (about 53,000 commits, mostly XMage's) and takes about five minutes. Splitting
again gives the same commits, so the pull merges only what's new. Update the commit and date above after a pull.

## Playmat

Playmat's WebSocket bridge, readable at the bookmark `playmat-client` under
`Mage.Server/src/main/java/mage/server/websocket/`. Its history is already in this repository.

## Files

Every file under `proxy/` is Nexus's unless listed here.

| File | From |
|------|------|
| `LICENSE.txt` | Nexus's repository root |
| `UPSTREAM.md`, `.gitignore`, `scripts/xmage-repo.sh` | ours |
| `pom.xml` | Nexus's, built against one XMage release's jars (`scripts/xmage-repo.sh`) for Java 17 |
| `GameCommands.java`, `MatchOptionsParser.java` | Nexus's, without the calls only Nexus's patched XMage has (`cheatSetup`, `setSkipInitShuffling`, `setSkipStartingPlayerChoice`) |
| `RestoreIds.java` | Nexus's, with `Entry` qualified so javac 21 resolves it |
| `DeckValidationTest.java` | Nexus's, with the banned deck's Alpha printings numbered as in the rest of the file |
