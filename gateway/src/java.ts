import { readdirSync } from 'node:fs';
import { join } from 'node:path';

// JBoss serialization reaches into these on Java 9 and later; Nexus starts its proxy with the same list
const OPENS = ['java.io', 'java.util', 'java.lang', 'java.lang.reflect', 'java.text']
  .map((pkg) => `--add-opens=java.base/${pkg}=ALL-UNNAMED`);

export interface JavaCommand {
  args: string[];
  cwd: string;
}

/** The release's own server in test mode; it listens on the port in its config.xml (17171 by default). */
export function testServer(releaseDir: string): JavaCommand {
  const serverDir = join(releaseDir, 'mage-server');
  const jar = readdirSync(join(serverDir, 'lib')).find((name) => /^mage-server-.*\.jar$/.test(name));
  if (!jar) throw new Error(`no mage-server jar in ${serverDir}/lib`);
  return {
    args: [
      ...OPENS, '-Xmx1024m', '-Dfile.encoding=UTF-8', '-Dsun.jnu.encoding=UTF-8', '-Dxmage.testMode=true',
      '-jar', join(serverDir, 'lib', jar),
    ],
    cwd: serverDir,
  };
}

export interface ProxyOptions {
  jar: string;
  releaseDir: string;
  /** The proxy's working folder, where it builds its card database. */
  runDir: string;
  host: string;
  port: number;
  wsPort: number;
}

export function proxy(options: ProxyOptions, deckPlugins = deckPluginsOf(options.releaseDir)): JavaCommand {
  const serverDir = join(options.releaseDir, 'mage-server');
  const classPath = [options.jar, join(options.releaseDir, 'mage-client', 'lib', '*'), ...deckPlugins].join(':');
  return {
    args: [
      ...OPENS, '-cp', classPath, 'org.mage.proxy.Main',
      '--host', options.host, '--port', String(options.port), '--wsPort', String(options.wsPort),
      // the release's default config: a listed server's own may disable formats, which it then refuses on join
      '--serverConfig', join(serverDir, 'config', 'config.xml'),
    ],
    cwd: options.runDir,
  };
}

function deckPluginsOf(releaseDir: string): string[] {
  const plugins = join(releaseDir, 'mage-server', 'plugins');
  return readdirSync(plugins).filter((name) => /^mage-deck-.*\.jar$/.test(name)).map((name) => join(plugins, name));
}
