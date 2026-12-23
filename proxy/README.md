# Playmage proxy

Lets the web client play on a stock XMage server. Stock servers speak only Java serialization over JBoss Remoting,
so the proxy logs players in with XMage's own client classes (`SessionImpl`) and talks to the browser in the web
client's JSON-RPC protocol.

One proxy serves one server, and it is built against that server's release: XMage refuses clients of another build.

## Build

```sh
scripts/xmage-repo.sh /home/viv/magic/xmage 1.4.63V2   # once per release: its jars as a Maven repository in .xmage/
mvn -B package                                          # tests, then target/mage-proxy-1.4.63V2.jar
```

`-Dxmage.build=<label>` builds for another release prepared the same way. The tests take about two minutes; the
first run builds XMage's card database in `db/` (about 260 MB).

`node scripts/dev.mjs` downloads a release, builds the proxy for it and starts both, the server in test mode
(see the script's header).

## Run

```sh
java --add-opens=java.base/java.io=ALL-UNNAMED --add-opens=java.base/java.util=ALL-UNNAMED \
     --add-opens=java.base/java.lang=ALL-UNNAMED --add-opens=java.base/java.lang.reflect=ALL-UNNAMED \
     --add-opens=java.base/java.text=ALL-UNNAMED \
     -cp 'target/mage-proxy-1.4.63V2.jar:<release>/mage-client/lib/*:<release>/mage-server/plugins/mage-deck-*.jar' \
     org.mage.proxy.Main --host beta.xmage.today --port 17171
```

| Option | Default | |
|---|---|---|
| `--host`, `--port` | `beta.xmage.today`, `17171` | the XMage server |
| `--wsPort`, `--bind` | `8787`, `127.0.0.1` | where web clients connect |
| `--allowedOrigins` | pages from localhost | exact origins, comma-separated |
| `--graceSecs` | `180` | how long a session waits for its page to come back |
| `--maxSessions` | `0` (no limit) | sessions held at once, waiting ones included |
| `--maxMessageBytes` | 4 MiB | largest request |
| `--serverConfig` | none | the server's `config/config.xml`: its deck formats, for `deckValidate`; without it no format is known |
| `--deserializationFilter` | `on` | `log` only reports the classes it would refuse |

Java 17 or later. The `--add-opens` flags let JBoss serialization reach into the JDK.

## Protocol

JSON-RPC 2.0 over WebSocket, as the web client speaks it (`Mage.Web.Client/src/core/rpc/`): requests with positional
params, server callbacks pushed as `{"method", "objectId", "messageId", "data"}`.

- `connectUser` logs in. Its restore token (`sessionGetRestoreToken`) takes the session back after a reload or a
  dropped connection, within the grace period; later it goes to the server as the restore id of the lost session,
  which gives the player's tables back.
- A connection whose session another connection took over is closed with code 4001, and must not log in again by
  itself. One whose session lost its link to the server is closed with 1012, and logs in again with its token.
- A refused call answers with the server's reason as the error message (code -32000).
- `gameResync` sends a game's open question again.
