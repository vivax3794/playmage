import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { BookOpen, Check, Info, LogOut, MessageSquare, Settings, WifiOff, Wrench } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { APP_NAME } from './brand';
import { CommitStamp } from './CommitStamp';
import { useT, type MessageKey } from './i18n';
import { useServerInfo } from './queries';
import { Avatar } from './social/Avatar';
import { LobbyButton } from './social/LobbyButton';
import { TableJoinWatch } from './social/TableJoinWatch';
import { useImportSheet } from './stores/importSheet';
import { useLobby } from './stores/lobby';
import { useSettings } from './stores/settings';
import { useSession } from './stores/session';
import { useShellUi } from './stores/shellUi';
import { useSignInBook } from './stores/signInBook';
import { Toaster } from './ui/Toaster';
import { IconButton } from './ui/Button';
import { Mark } from './ui/Mark';
import { Stitch } from './ui/Stitch';
import styles from './AppShell.module.css';

const NAV: { to: string; label: MessageKey; end?: boolean }[] = [
  { to: '/tables', label: 'shell.nav.tables' },
  { to: '/decks', label: 'shell.nav.decks' },
  { to: '/events', label: 'shell.nav.events' },
  { to: '/history', label: 'shell.nav.history' },
  ...(import.meta.env.DEV ? [{ to: '/dev', label: 'shell.nav.dev' as const }] : []),
];

// the import sheet loads the first time it opens, then stays mounted so it can animate out
const ImportSheet = lazy(() => import('./decks/import/ImportSheet').then((module) => ({ default: module.ImportSheet })));

// the lobby drawer loads the first time it opens
const LobbyDrawer = lazy(() => import('./social/LobbyDrawer').then((module) => ({ default: module.LobbyDrawer })));

// settings load the first time they open, then stay mounted so the dialog can animate out
const SettingsDialog = lazy(() => import('./screens/SettingsDialog').then((module) => ({ default: module.SettingsDialog })));

const FeedbackDialog = lazy(() => import('./screens/FeedbackDialog').then((module) => ({ default: module.FeedbackDialog })));

/** Planned maintenance, from the server info: when it starts, and what it means for new tables. */
export function MaintenanceChip() {
  const info = useServerInfo();
  const at = info.data?.maintenanceAt ?? 0;
  if (!at) return null;
  return <MaintenanceBanner key={at} at={at} message={info.data?.maintenanceMessage?.trim()} />;
}

function MaintenanceBanner({ at, message }: { at: number; message?: string }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const label = at > now
    ? t('shell.maintenance', { time: new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) })
    : t('shell.maintenanceNow');
  return (
    <span className={styles.maintenance} role="status" title={[t('shell.maintenanceHint'), message].filter(Boolean).join(' ')}>
      <Wrench size={16} aria-hidden="true" />
      {label}
    </span>
  );
}

function FeedbackHost() {
  const open = useShellUi((state) => state.feedbackOpen);
  const setOpen = useShellUi((state) => state.setFeedbackOpen);
  const [loaded, setLoaded] = useState(false);
  if (open && !loaded) setLoaded(true);
  return loaded ? <Suspense fallback={null}><FeedbackDialog open={open} onOpenChange={setOpen} /></Suspense> : null;
}

function SettingsHost({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
  const [loaded, setLoaded] = useState(false);
  if (open && !loaded) setLoaded(true);
  return loaded ? <Suspense fallback={null}><SettingsDialog open={open} onOpenChange={onOpenChange} /></Suspense> : null;
}

function SocialHost() {
  const lobbyOpened = useLobby((state) => state.open);
  const [loaded, setLoaded] = useState(false);
  if (lobbyOpened && !loaded) setLoaded(true);
  return loaded ? <Suspense fallback={null}><LobbyDrawer /></Suspense> : null;
}

function ImportSheetHost() {
  const opened = useImportSheet((state) => state.session > 0);
  return opened ? <Suspense fallback={null}><ImportSheet /></Suspense> : null;
}

/** The mat every screen outside a match is printed on. */
export function AppShell() {
  const userName = useSession((state) => state.userName);
  const connection = useSession((state) => state.connection);
  const signOut = useSession((state) => state.signOut);
  const servers = useSession((state) => state.servers);
  const playingOn = useSession((state) => state.playingOn);
  const playOn = useSession((state) => state.playOn);
  const serverUrl = useSession((state) => state.serverUrl);
  const ownAvatar = useSignInBook((state) => (playingOn === null ? undefined : state.gateways[serverUrl]?.looks[playingOn]?.avatarId));
  const avatarId = useSettings((state) => ownAvatar ?? state.settings.avatarId);
  const navigate = useNavigate();
  const settingsOpen = useShellUi((state) => state.settingsOpen);
  const setSettingsOpen = useShellUi((state) => state.setSettingsOpen);
  const serverInfo = useServerInfo().data;
  const t = useT();

  return (
    <div className={styles.mat}>
      <Stitch />
      <header className={styles.rail}>
        <NavLink to="/" className={styles.brand} aria-label={t('shell.home', { app: APP_NAME })}>
          <Mark />
          <span>{APP_NAME}</span>
        </NavLink>
        <nav className={styles.nav} aria-label={t('shell.nav')}>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => [styles.navItem, isActive ? styles.active : ''].join(' ')}
            >
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
        <div className={styles.tools}>
          {connection !== 'open' && (
            <span className={styles.offline} role="status">
              <WifiOff size={16} aria-hidden="true" />
              {connection === 'reconnecting' ? t('shell.reconnecting') : t('shell.offline')}
            </span>
          )}
          <MaintenanceChip />
          <LobbyButton />
          <IconButton label={t('shell.guide')} icon={<BookOpen size={18} />} onClick={() => navigate('/guide')} />
          <IconButton label={t('shell.settings')} icon={<Settings size={18} />} onClick={() => setSettingsOpen(true)} />
          <DropdownMenu.Root>
            <DropdownMenu.Trigger className={styles.user}>
              <Avatar name={userName} avatarId={avatarId} size="sm" />
              <span>{userName}</span>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className={styles.menu} align="end" sideOffset={8}>
                <DropdownMenu.Item className={styles.menuItem} onSelect={() => setSettingsOpen(true)}>
                  <Settings size={16} aria-hidden="true" /> {t('shell.settings')}
                </DropdownMenu.Item>
                <DropdownMenu.Item className={styles.menuItem} onSelect={() => useShellUi.getState().setFeedbackOpen(true)}>
                  <MessageSquare size={16} aria-hidden="true" /> {t('shell.feedback')}
                </DropdownMenu.Item>
                <DropdownMenu.Item className={styles.menuItem} onSelect={() => navigate('/guide')}>
                  <BookOpen size={16} aria-hidden="true" /> {t('shell.guide')}
                </DropdownMenu.Item>
                <DropdownMenu.Item className={styles.menuItem} onSelect={() => navigate('/about')}>
                  <Info size={16} aria-hidden="true" /> {t('shell.about')}
                </DropdownMenu.Item>
                <DropdownMenu.Separator className={styles.menuRule} />
                {servers.length > 1 && (
                  <>
                    <DropdownMenu.Label className={styles.menuLabel}>{t('shell.playingOn')}</DropdownMenu.Label>
                    <DropdownMenu.RadioGroup value={playingOn ?? ''} onValueChange={playOn}>
                      {servers.map((server) => (
                        <DropdownMenu.RadioItem key={server.id} value={server.id} disabled={server.phase !== 'signedIn'} className={styles.menuItem}>
                          <span className={styles.menuCheck} aria-hidden="true">
                            <DropdownMenu.ItemIndicator><Check size={16} /></DropdownMenu.ItemIndicator>
                          </span>
                          {server.label}
                          {server.phase !== 'signedIn' && <span className={styles.menuNote}>{t('shell.serverSignedOut')}</span>}
                        </DropdownMenu.RadioItem>
                      ))}
                    </DropdownMenu.RadioGroup>
                    <DropdownMenu.Separator className={styles.menuRule} />
                  </>
                )}
                <DropdownMenu.Item className={styles.menuItem} onSelect={() => void signOut(false)}>
                  <LogOut size={16} aria-hidden="true" /> {t('shell.signOut')}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>
      <main className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.buildFoot} aria-label="Build information">
        <CommitStamp compact serverCommit={serverInfo?.commit} serverVersion={serverInfo?.version} />
      </footer>
      <SocialHost />
      <TableJoinWatch />
      <SettingsHost open={settingsOpen} onOpenChange={setSettingsOpen} />
      <FeedbackHost />
      <ImportSheetHost />
      <Toaster />
    </div>
  );
}
