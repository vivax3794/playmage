import { Box, Text, useStdout } from 'ink';
import { useSyncExternalStore } from 'react';
import type { FrontStatus, Phase, ServerStatus, Stage, Status } from './status.js';

const COLORS: Record<Phase, string> = { waiting: 'gray', working: 'yellow', ready: 'green', failed: 'red' };

function useStatus(status: Status) {
  const subscribe = (onChange: () => void) => {
    status.on('change', onChange);
    return () => void status.off('change', onChange);
  };
  const servers = useSyncExternalStore(subscribe, () => status.servers());
  const log = useSyncExternalStore(subscribe, () => status.log());
  const front = useSyncExternalStore(subscribe, () => status.front());
  return { servers, log, front };
}

function FrontLine({ front }: { front: FrontStatus }) {
  const clients = `${front.clients} ${front.clients === 1 ? 'client' : 'clients'}`;
  return (
    <Text>
      <Text bold>Playmage gateway</Text>
      {'  '}
      <Text color={COLORS[front.phase]}>{front.address}</Text>
      {front.phase === 'ready' ? <Text color="gray">  {clients}</Text> : front.detail && <Text dimColor>  {front.detail}</Text>}
    </Text>
  );
}

function StageCell({ stage, ready, width }: { stage: Stage | undefined; ready: string; width: number }) {
  if (!stage) return <Box width={width}><Text color="gray">–</Text></Box>;
  const text = stage.phase === 'ready' ? ready : stage.detail ?? stage.phase;
  return (
    <Box width={width}>
      <Text color={COLORS[stage.phase]} wrap="truncate-end">{text}</Text>
    </Box>
  );
}

/** A local entry's address takes its test server's colour, with the server's state until it is up. */
function ServerCell({ server, width }: { server: ServerStatus; width: number }) {
  const address = `${server.entry.host}:${server.entry.port}`;
  const stage = server.server;
  const state = stage && stage.phase !== 'ready' ? stage.detail ?? stage.phase : undefined;
  return (
    <Box width={width}>
      <Text color={stage ? COLORS[stage.phase] : undefined} wrap="truncate-end">
        {address}{state && <Text dimColor> {state}</Text>}
      </Text>
    </Box>
  );
}

export function StatusScreen({ status }: { status: Status }) {
  const { servers, log, front } = useStatus(status);
  const { stdout } = useStdout();
  const logRows = Math.max(3, (stdout.rows || 24) - servers.length - 6);
  return (
    <Box flexDirection="column">
      <FrontLine front={front} />
      <Box marginTop={1}>
        <Box width={28}><Text bold>Server</Text></Box>
        <Box width={30}><Text bold>Release</Text></Box>
        <Box width={12}><Text bold>Proxy build</Text></Box>
        <Box width={24}><Text bold>Proxy</Text></Box>
        <Text bold>Clients</Text>
      </Box>
      {servers.map((server) => (
        <Box key={server.entry.id}>
          <ServerCell server={server} width={28} />
          <StageCell stage={server.release} ready={server.releaseName ?? 'ready'} width={30} />
          <StageCell stage={server.build} ready="built" width={12} />
          <StageCell stage={server.proxy} ready={`ws://127.0.0.1:${server.proxy.port}`} width={24} />
          <Text color={server.connections > 0 ? undefined : 'gray'}>{server.connections}</Text>
        </Box>
      ))}
      <Box marginTop={1} flexDirection="column">
        {log.slice(-logRows).map((line, index) => (
          <Text key={`${line.at}-${index}`} wrap="truncate-end">
            <Text color="gray">{line.source} </Text>{line.text}
          </Text>
        ))}
      </Box>
    </Box>
  );
}
