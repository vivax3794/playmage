# Playmage gateway

Runs a proxy for every XMage server in its list, each built against that server's own release, shows their status in
the terminal, and gives the web client one address for all of them: `ws://localhost:8787`, the sign-in screen's
default. A client that knows nothing of the gateway sees the first listed server there (see Protocol).

## Run

Needs Node 24, system `java` (17 or later), Maven, `unzip` and `bash`.

```sh
npm ci
npm start                # the status screen; Ctrl-C stops every proxy and server it started
npm start -- --log       # plain log lines, for hosting or when output isn't a terminal
```

| Option | Default | |
|---|---|---|
| `--servers <file>` | `servers.json` here | the server list |
| `--host`, `--port` | `127.0.0.1`, `8787` | where clients connect |
| `--allowed-origins <list>` | pages from localhost | the web pages allowed to connect, as exact origins, comma-separated |
| `--proxy-port <n>` | `8788` | the first server's proxy port; each next server gets the next port |
| `--log` | off | log lines instead of the status screen |

A browser lets any site open a WebSocket to localhost, so the gateway refuses pages from elsewhere: with the
default, a client served from `localhost` or `127.0.0.1` gets in, as do scripts that send no origin. A client
hosted under another address needs its origin in `--allowed-origins`.

One gateway at a time: a second one exits at once, since its servers and proxies would need the same ports and
folders.

The first start downloads each release (about 250 MB), builds the proxy for it (a minute or two) and each proxy
builds its card database (a few minutes). After that a start takes seconds. A proxy is built again when its sources
change, and a release is fetched again when a server's launcher home points at a new one.

## The server list

`servers.json` is an array of:

| Field | |
|---|---|
| `id` | a-z, 0-9 and `-`; names the server's folders in `.cache/run/` |
| `home` | the launcher home whose `config.json` names the release (`XMage.full`), such as `https://xmage.today/` |
| `host`, `port` | the XMage server |
| `local` | `true` runs the release's own server in test mode on `port` (any user name, cheats on); `host` should then be `localhost` |

The shipped list has the beta release twice, as a local test server (proxy on 8788, and the one 8787 goes to) and as
beta.xmage.today itself (proxy on 8789), then ymage.matoro.cc (proxy on 8790).

Two servers on one release share its download and its proxy build; each gets its own proxy process and card
database. A proxy or test server that exits is started again after 1 s, then after up to 30 s while it keeps exiting.

## Protocol

The proxy's JSON-RPC (`../proxy/README.md`), with a few additions. A client that uses none of them sees the first
listed server alone, as if it had connected to that server's proxy.

Each client connection gets its own connection to a server's proxy, opened by the first call for that server. A
call goes to:

1. the server its `server` member names: `{"jsonrpc": "2.0", "id": 7, "method": "connectUser", "params": […],
   "server": "beta"}`. The member is removed before the call is passed on.
2. else, the server that sent one of the UUIDs among its parameters: rooms, tables, games, drafts, tournaments and
   chats are named by random UUIDs, and the gateway notes every UUID each server sends this connection.
   `roomJoinTable(…, roomId, tableId, …)` goes to the server whose room and table those are.
3. else, the first listed server.

Calls without ids, such as `connectUser`, `getServerState`, `searchCards`, `lookupCards` and `deckValidate`, need
the `server` member for any other server. Each server has its own session: a name, a password and a restore token
(`sessionGetRestoreToken` with `server`) per server.

Every reply and callback carries `"server": "<id>"` for where it came from. Callback `messageId`s count up per
server, so a client signed in to several servers orders callbacks per server.

Answered by the gateway:

- `gatewayServers`: `[{"id", "host", "port", "local", "release", "ready"}]`, the listed servers in order.
- While a server's proxy isn't up: `ping` succeeds, and other calls fail with -32000, "<host>:<port> is still
  starting" (or "is unavailable" when it failed).
- An unknown `server`: -32602.

When a server's connection closes:

- for a client that has never named a server, the first listed server's closing closes the client's connection
  with the same code (4001: signed in elsewhere; a dropped proxy as 1012, so the client signs in again);
- otherwise the client's connection stays open, its unanswered calls to that server fail with -32001, and the
  gateway sends `{"method": "GATEWAY_SERVER_CLOSED", "server": "<id>", "data": {"code", "reason"}}`. The next call
  for that server opens a new connection, where the client signs in again with its token.

Requests without an id (`setCapabilities`) go to every server's connection, including ones opened later.

## Cache

Everything goes into `.cache/` (ignored): `downloads/` (release zips), `releases/<label>/` (unpacked), `repo/` (each
release's jars as a Maven repository, from `../proxy/scripts/xmage-repo.sh`), `proxies/<label>.jar` and
`run/<id>/` (a proxy's working folder and card database). The label is the launcher home's host and the
build the release names, such as `xmage.today_1.4.63-dev_2026-11-17_18-06`: forks keep XMage's version number while
their code differs, and may reuse each other's build names. The build is the zip's name without `mage-full_`, or the
config's `XMage.version` for a plain `mage-full.zip` (ymage's `20261222T233602`). Deleting a folder makes the next start
rebuild it.

## Checks

```sh
npm run typecheck
npm test
```
