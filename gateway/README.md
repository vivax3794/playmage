# Playmage gateway

Runs a proxy for every XMage server in its list, each built against that server's own release, and shows their
status in the terminal. Later it will also give the web client one address for all of them; until then the client
signs in to a proxy's own port.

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
| `--proxy-port <n>` | `8788` | the first server's proxy port; each next server gets the next port |
| `--log` | off | log lines instead of the status screen |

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

The shipped list has the beta release twice, as a local test server (proxy on 8788) and as beta.xmage.today itself
(proxy on 8789), then ymage.matoro.cc (proxy on 8790).

Two servers on one release share its download and its proxy build; each gets its own proxy process and card
database. A proxy or test server that exits is started again after 1 s, then after up to 30 s while it keeps exiting.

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
