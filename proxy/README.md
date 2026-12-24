# Playmage proxy

Lets the web client play on a stock XMage server. Stock servers speak only Java serialization over JBoss Remoting,
so the proxy logs players in with XMage's own client classes (`SessionImpl`) and talks to the browser in the web
client's JSON-RPC protocol.

One proxy serves one server, and it is built against that server's release: XMage refuses clients of another build.

## Build

The quickest start is `node scripts/dev.mjs --home https://beta.xmage.today/`. It reads that launcher home's
`config.json`, downloads its release into `.xmage/releases/<label>/`, builds the proxy for it, and starts the
release's own server in test mode on `localhost:17171` with the proxy in front on `ws://127.0.0.1:8787`. That is a
local copy of the beta server, not beta itself. `--no-server` skips the server; the script's header lists the
other options.

By hand, for a release unpacked anywhere (a folder with `mage-client/` and `mage-server/`):

```sh
scripts/xmage-repo.sh <release> <label>   # once per release: its jars as a Maven repository in .xmage/
mvn -B package -Dxmage.build=<label>      # tests, then target/mage-proxy-<label>.jar
```

The label names the build, not the version (`dev.mjs` uses the zip's name, such as `1.4.63-dev_2026-11-17_18-06`):
forks that keep XMage's version number while their code differs need labels of their own. The tests take about two
minutes; the first run builds XMage's card database in `db/` (about 260 MB).

## Run

```sh
java --add-opens=java.base/java.io=ALL-UNNAMED --add-opens=java.base/java.util=ALL-UNNAMED \
     --add-opens=java.base/java.lang=ALL-UNNAMED --add-opens=java.base/java.lang.reflect=ALL-UNNAMED \
     --add-opens=java.base/java.text=ALL-UNNAMED \
     -cp 'target/mage-proxy-<label>.jar:<release>/mage-client/lib/*:<release>/mage-server/plugins/mage-deck-*.jar' \
     org.mage.proxy.Main --host beta.xmage.today --port 17171
```

`<release>` is the release folder the proxy was built from (for `dev.mjs`, `.xmage/releases/<label>/`). This is how
to play on a real server such as beta: the client signs in to `ws://localhost:8787` and the proxy logs in there.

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
- Signing in with a restore token the proxy still holds takes that session over. The connection whose session was
  taken over is closed with code 4001, and must not log in again by itself. One whose session lost its link to the
  server is closed with 1012, and logs in again with its token.
- A refused call answers with the server's reason as the error message (code -32000).
- `gameResync` sends a game's open question again.
