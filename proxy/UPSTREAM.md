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

Most of Nexus's proxy is gone here (its own WebSocket protocol, its session class, its test page and tools): a Nexus
change to one of those files comes back as a modify/delete conflict. Resolve it by deleting the file again, and port
the change by hand if it fixes something our files share.

## Playmat

Playmat's WebSocket bridge, readable at the bookmark `playmat-client` under
`Mage.Server/src/main/java/mage/server/websocket/`. Its history is already in this repository.

## Files

| File | From |
|------|------|
| `LICENSE.txt` | Nexus's repository root |
| `CallbackSequencer`, `CardCatalog`, `DeckJson`, `DeckValidation`, `org/jboss/mx/util/ObjectNameFactory` and their tests, `log4j.properties`, test resources | Nexus's |
| `DeserializationFilter` | Nexus's, logging without Nexus's gateway |
| `ServerMessageMailbox` and its test | Nexus's, with the helpers of Nexus's `CallbackEvents` and `ErrorClassifier` that read the server's messages |
| `DeckValidationTest` | Nexus's, with the banned deck's Alpha printings numbered as in the rest of the file |
| `Config` and its test | Nexus's, down to the options the proxy has |
| `pom.xml` | Nexus's, built against one XMage release's jars (`scripts/xmage-repo.sh`) for Java 17 |
| `StockSession` | the session half of Nexus's `ProxyClient` (callback order, outdated updates, handshake messages, keep-alive, grace period) |
| `JsonCodec`, `CardNameCache`, `PromptMarkers`, `EndGameInfo`, `OptionsMapper` and their tests | Playmat's bridge |
| `RpcCall`, `RpcMethod`, `RpcException`, `RpcRegistry`, `RpcServer` | Playmat's bridge (`rpc/`, `WebSocketServerImpl`), for a proxy |
| `CardSearch` | Playmat's `service/CardSearchService`, over stock's `CardCriteria` |
| everything else | ours |
