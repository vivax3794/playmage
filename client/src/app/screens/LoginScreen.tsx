import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { APP_NAME } from '../brand';
import { CommitStamp } from '../CommitStamp';
import { apiOn, rpc } from '../connection';
import { useT } from '../i18n';
import { useDefaultSleeve } from '../looks/looks';
import { RpcError } from '../../core/rpc/RpcClient';
import { DEFAULT_AVATAR_ID, flagChoices, SIGILS, sigilOf } from '../../core/social/identity';
import type { StarterDeck } from '../stores/decks';
import { useSession, type ServerSignIn } from '../stores/session';
import { useSettings } from '../stores/settings';
import { useSignInBook, type ServerLook } from '../stores/signInBook';
import { notify } from '../stores/toasts';
import { Button } from '../ui/Button';
import { CardFace } from '../ui/CardFace';
import { Field, SelectField } from '../ui/Field';
import { Mark } from '../ui/Mark';
import { MatPrint } from '../ui/MatPrint';
import { SigilIcon } from '../ui/SigilIcon';
import { wornSleeve } from '../ui/sleeves';
import styles from './LoginScreen.module.css';

type GatewayStatus = 'checking' | 'online' | 'offline';

/** A server on the sign-in list: one of the gateway's, or the address itself (id ''). */
interface ServerOption {
  id: string;
  label: string;
  release: string | null;
  ready: boolean;
}

const DEAL_MS = 700;
const ART_EVERY_MS = 9000;
const POLL_MS = 3000;
const NAME_RULE = /^[A-Za-z0-9_]{3,14}$/;

/**
 * Sitting down at the table: the mat sews its edge in, the name is printed in register, and the player picks the
 * servers to sit down on, through the gateway at the address below. Signing in deals the deck across the table on the
 * way to Play.
 */
export function LoginScreen() {
  const session = useSession();
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  // game links go stale across sign-ins; anything else is worth returning to, unless the server restarted under it
  const [restarted] = useState(session.expired);
  const destination = !restarted && from && !from.startsWith('/game/') && from !== '/login' ? from : '/';
  const book = useSignInBook();
  const avatarId = useSettings((state) => state.settings.avatarId);
  const flag = useSettings((state) => state.settings.flag);
  const updateSettings = useSettings((state) => state.update);
  const [serverUrl, setServerUrl] = useState(session.serverUrl);
  const [editGateway, setEditGateway] = useState(false);
  const [dealing, setDealing] = useState(false);
  const [refused, setRefused] = useState(0);
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const gatewayUrl = serverUrl.trim();
  const gateway = useGateway(gatewayUrl);
  const art = useRotatingArt();
  const resumed = useRef(false);
  // another sign-in took the session over: this tab waits for the player instead of taking it back by itself
  const [takingBack, setTakingBack] = useState(false);
  const elsewhere = session.signedInElsewhere || takingBack;

  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    void session.resume().then((ok) => {
      if (!ok) return;
      if (restarted) notify(t('login.restarted.title'), t('login.restarted.text'), 'info');
      navigate(destination, { replace: true });
    });
  }, [session, navigate, destination, restarted, t]);

  const page = book.gateways[gatewayUrl];
  const looks = page?.looks ?? {};
  // a first visit sits down on the first listed server; an address that isn't a gateway is its one server
  const picked = gateway.servers.length === 1 && gateway.servers[0].id === ''
    ? ['']
    : (page?.picked ?? gateway.servers.slice(0, 1).map((server) => server.id)).filter((id) => gateway.servers.some((server) => server.id === id));
  const name = book.userName.trim();
  const nameError = name && !NAME_RULE.test(name) ? t('login.nameRule') : null;
  const nameOn = (id: string) => looks[id]?.userName ?? name;
  const busy = session.phase === 'signingIn' || dealing;
  const canSubmit = picked.length > 0 && picked.every((id) => NAME_RULE.test(nameOn(id)));
  const rowError = (id: string) => (session.serverUrl === gatewayUrl ? session.servers.find((server) => server.id === id)?.error ?? null : null);

  function toggle(id: string, on: boolean) {
    book.setPicked(gatewayUrl, on ? [...picked, id] : picked.filter((other) => other !== id));
  }

  function seated() {
    // the deck is dealt across the table, then Play takes over
    setDealing(true);
    setTimeout(() => navigate(destination, { replace: true }), DEAL_MS);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    const choices: ServerSignIn[] = gateway.servers
      .filter((server) => picked.includes(server.id))
      .map((server) => ({ id: server.id, label: server.label, userName: nameOn(server.id), password: passwords[server.id] ?? '' }));
    if (await session.signIn(gatewayUrl, choices)) seated();
    else setRefused((count) => count + 1);
  }

  async function takeBack() {
    setTakingBack(true);
    if (await session.takeBack()) {
      seated();
      return;
    }
    // what this tab had no longer works: the form, saying why
    setTakingBack(false);
    setRefused((count) => count + 1);
  }

  const elsewhereName = session.servers.find((server) => server.signedInElsewhere)?.userName ?? name;

  return (
    <div className={[styles.mat, dealing ? styles.leaving : ''].join(' ')}>
      <div className={styles.art} aria-hidden="true">
        <MatPrint key={art ? `${art.setCode}:${art.cardNumber}` : 'none'} card={art} />
      </div>
      <SewnEdge />

      <header className={styles.brand}>
        <span className={styles.mark}><Mark size={112} /></span>
        <h1 className={styles.wordmark} aria-label={APP_NAME}>
          {/* three separations of a screen print sliding into register */}
          <span className={styles.passShadow} aria-hidden="true">{APP_NAME}</span>
          <span className={styles.passLight} aria-hidden="true">{APP_NAME}</span>
          <span className={styles.passKey} aria-hidden="true">{APP_NAME}</span>
        </h1>
      </header>

      {elsewhere && (
        <section className={styles.seat} aria-labelledby="elsewhere-title">
          <h2 id="elsewhere-title" className={styles.seatLabel}>{t('login.elsewhere.title')}</h2>
          <p className={styles.notice} role="status">{t('login.elsewhere.text', { name: elsewhereName })}</p>
          <Button type="button" variant="decision" size="xl" busy={busy || takingBack} className={styles.submit} onClick={() => void takeBack()}>
            {t('login.elsewhere.useHere', { app: APP_NAME })}
          </Button>
          <p className={styles.quiet}>{t('login.elsewhere.hint')}</p>
          <button type="button" className={styles.linkButton} onClick={() => useSession.setState({ signedInElsewhere: false })}>
            {t('login.elsewhere.other')}
          </button>
        </section>
      )}

      <form key={refused} hidden={elsewhere} className={[styles.seat, refused > 0 ? styles.refused : ''].join(' ')} onSubmit={submit} aria-labelledby="seat-title">
        <h2 id="seat-title" className={styles.seatLabel}>{t('login.title.sit')}</h2>

        <SeatPlate name={name && !nameError ? name : ''} avatarId={avatarId} placeholder={t('login.yourName')} />
        <Field
          label={t('login.playerName')}
          value={book.userName}
          autoComplete="username"
          autoFocus
          maxLength={14}
          onChange={(event) => book.setUserName(event.target.value)}
          error={nameError}
          required
        />
        <div className={styles.lookRow}>
          <SigilSelect label={t('login.sigil')} value={avatarId} onChange={(value) => updateSettings({ avatarId: value ?? DEFAULT_AVATAR_ID })} />
          <FlagSelect label={t('login.flag')} value={flag} onChange={(value) => updateSettings({ flag: value ?? 'world' })} />
        </div>

        <fieldset className={styles.servers}>
          <legend className={styles.serversLabel}>{t('login.servers')}</legend>
          {gateway.status === 'online' && gateway.servers.map((server) => (
            <ServerRow
              key={server.id}
              server={server}
              picked={picked.includes(server.id)}
              onPick={(on) => toggle(server.id, on)}
              open={open === server.id}
              onOpen={() => setOpen((current) => (current === server.id ? null : server.id))}
              look={looks[server.id] ?? {}}
              onLook={(patch) => book.setLook(gatewayUrl, server.id, patch)}
              globalName={name}
              password={passwords[server.id] ?? ''}
              onPassword={(password) => setPasswords((current) => ({ ...current, [server.id]: password }))}
              error={rowError(server.id)}
            />
          ))}
          {gateway.status === 'checking' && <p className={styles.quiet}>{t('login.server.checking')}…</p>}
          {gateway.status === 'offline' && <p className={styles.quiet}>{t(navigator.onLine ? 'login.gateway.unreachable' : 'login.server.noNetwork')}</p>}
        </fieldset>

        <div className={styles.server}>
          <button type="button" className={styles.serverChip} aria-expanded={editGateway} onClick={() => setEditGateway((value) => !value)}>
            <span className={[styles.dot, styles[gateway.status]].join(' ')} aria-hidden="true" />
            <span>{describeAddress(serverUrl) ?? t('login.server.choose')}</span>
            <span className={styles.statusText}>{t(gateway.status === 'online' ? 'login.server.online' : gateway.status === 'offline' ? (navigator.onLine ? 'login.server.offline' : 'login.server.noNetwork') : 'login.server.checking')}</span>
            <ChevronDown size={15} aria-hidden="true" className={editGateway ? styles.flipped : ''} />
          </button>
          {editGateway && (
            <Field
              label={t('login.gateway.address')}
              value={serverUrl}
              onChange={(event) => setServerUrl(event.target.value)}
              hint={t('login.server.hint')}
              spellCheck={false}
            />
          )}
        </div>

        {session.expired && !session.error && <p className={styles.error} role="alert">{t('login.serverRestarted')}</p>}
        {session.error && <p className={styles.error} role="alert">{session.error}</p>}

        <Button type="submit" variant="decision" size="xl" busy={busy} disabled={!canSubmit} className={styles.submit}>
          {t(busy ? 'login.submit.busy' : 'login.submit.sit')}
        </Button>

        <nav className={styles.legal} aria-label={t('shell.about')}>
          <Link to="/about" className={styles.about}>{t('shell.about')}</Link>
          <CommitStamp compact />
        </nav>
      </form>

      <Deck dealing={dealing} />
    </div>
  );
}

interface ServerRowProps {
  server: ServerOption;
  picked: boolean;
  onPick(on: boolean): void;
  open: boolean;
  onOpen(): void;
  look: ServerLook;
  onLook(patch: ServerLook): void;
  globalName: string;
  password: string;
  onPassword(password: string): void;
  error: string | null;
}

/** A server to sit down on, with the name, sigil, flag and password used there when they differ. */
function ServerRow({ server, picked, onPick, open, onOpen, look, onLook, globalName, password, onPassword, error }: ServerRowProps) {
  const t = useT();
  const ownName = look.userName ?? '';
  const nameError = ownName && !NAME_RULE.test(ownName) ? t('login.nameRule') : null;
  const own = [look.userName && t('login.server.as', { name: look.userName }), password && t('login.password')].filter(Boolean).join(' · ');
  return (
    <div className={[styles.serverRow, picked ? styles.serverPicked : ''].join(' ')}>
      <div className={styles.serverLine}>
        <label className={styles.serverPick}>
          <input type="checkbox" checked={picked} onChange={(event) => onPick(event.target.checked)} />
          <span className={styles.serverName}>{server.label}</span>
        </label>
        <span className={styles.serverState}>
          {[server.release, server.ready ? null : t('login.server.starting')].filter(Boolean).join(' · ')}
        </span>
        <button
          type="button"
          className={styles.serverOwn}
          aria-expanded={open}
          aria-label={t('login.server.ownLabel', { server: server.label })}
          onClick={onOpen}
        >
          <span>{own || t('login.server.own')}</span>
          <ChevronDown size={15} aria-hidden="true" className={open ? styles.flipped : ''} />
        </button>
      </div>
      {error && <p className={styles.rowError} role="alert">{error}</p>}
      {open && (
        <div className={styles.serverLook}>
          <Field
            label={t('login.server.name')}
            value={ownName}
            placeholder={globalName}
            maxLength={14}
            onChange={(event) => onLook({ userName: event.target.value })}
            error={nameError}
          />
          <div className={styles.lookRow}>
            <SigilSelect label={t('login.sigil')} value={look.avatarId} same onChange={(value) => onLook({ avatarId: value })} />
            <FlagSelect label={t('login.flag')} value={look.flag} same onChange={(value) => onLook({ flag: value })} />
          </div>
          <Field
            label={t('login.password')}
            type="password"
            value={password}
            autoComplete="current-password"
            hint={t('login.server.passwordHint')}
            onChange={(event) => onPassword(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}

/** The sigil, or with same, "the one used everywhere" (undefined). */
function SigilSelect({ label, value, same = false, onChange }: { label: string; value: number | undefined; same?: boolean; onChange(value: number | undefined): void }) {
  const t = useT();
  return (
    <SelectField label={label} value={value ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : undefined)}>
      {same && <option value="">{t('login.look.same')}</option>}
      <option value={DEFAULT_AVATAR_ID}>{t('login.sigil.initial')}</option>
      {SIGILS.map((sigil) => <option key={sigil.id} value={sigil.id}>{sigil.label}</option>)}
    </SelectField>
  );
}

const FLAGS = flagChoices();

function FlagSelect({ label, value, same = false, onChange }: { label: string; value: string | undefined; same?: boolean; onChange(value: string | undefined): void }) {
  const t = useT();
  return (
    <SelectField label={label} value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)}>
      {same && <option value="">{t('login.look.same')}</option>}
      {FLAGS.map((choice) => <option key={choice.code} value={choice.code}>{choice.label}</option>)}
    </SelectField>
  );
}

/** How you'll appear at the table, printed as you type. */
function SeatPlate({ name, avatarId, placeholder }: { name: string; avatarId: number; placeholder: string }) {
  const sigil = sigilOf(avatarId);
  return (
    <div className={[styles.plate, name ? styles.plateOn : ''].join(' ')} aria-hidden="true">
      <span key={sigil ?? name.slice(0, 1)} className={styles.avatar}>
        {sigil ? <SigilIcon sigil={sigil} size="0.9em" /> : name ? name.slice(0, 1).toUpperCase() : '?'}
      </span>
      <span className={styles.plateText}>
        <span className={styles.plateName}>{name || placeholder}</span>
      </span>
    </div>
  );
}

/** The stitched edge, sewn around the mat when the page opens. */
function SewnEdge() {
  return (
    <svg className={styles.edge} aria-hidden="true" preserveAspectRatio="none">
      <rect className={styles.groove} x="1.5" y="1.5" width="calc(100% - 3px)" height="calc(100% - 3px)" rx="18" ry="18" />
      <rect className={styles.thread} x="1.5" y="1.5" width="calc(100% - 3px)" height="calc(100% - 3px)" rx="18" ry="18" />
    </svg>
  );
}

const DECK_SIZE = 7;

/** A sleeved deck set down by the seat; it deals itself across the table on sign-in. */
function Deck({ dealing }: { dealing: boolean }) {
  const sleeve = wornSleeve(useDefaultSleeve(), 'login');
  return (
    <div className={[styles.deck, dealing ? styles.dealing : ''].join(' ')} aria-hidden="true">
      {Array.from({ length: DECK_SIZE }, (_, index) => (
        <div
          key={index}
          className={styles.deckCard}
          style={{
            ['--i' as string]: index,
            ['--angle' as string]: `${(index - (DECK_SIZE - 1) / 2) * 14}deg`,
          } as CSSProperties}
        >
          <CardFace card={{}} hidden sleeve={sleeve} size="small" />
        </div>
      ))}
    </div>
  );
}

/** The address's host, or null when there is no address yet. */
function describeAddress(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return url || null;
  }
}

/**
 * Whether the gateway answers, and its servers; checked on load and when the address changes (the connection is kept
 * for sign-in), and again every few seconds while a server is still starting. An address that isn't a gateway is a
 * server reached directly: its one entry.
 */
function useGateway(url: string): { status: GatewayStatus; servers: ServerOption[] } {
  const [result, setResult] = useState<{ url: string; status: GatewayStatus; servers: ServerOption[] } | null>(null);
  // the installed app opens offline too (its shell is cached): check again when the network comes back
  const [recheck, setRecheck] = useState(0);
  useEffect(() => {
    const again = () => setRecheck((count) => count + 1);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, []);
  const starting = result?.url === url && result.servers.some((server) => !server.ready);
  useEffect(() => {
    if (!starting) return;
    const timer = setInterval(() => setRecheck((count) => count + 1), POLL_MS);
    return () => clearInterval(timer);
  }, [starting]);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        // a sign-in (or a resumed session) may already be opening this connection: wait for it instead
        for (let waited = 0; rpc.getStatus() === 'connecting' && rpc.getUrl() === url && waited < 5000; waited += 150) {
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
        if (rpc.getStatus() !== 'open' || rpc.getUrl() !== url) await rpc.connect(url);
        const servers = await gatewayServers(url);
        if (!cancelled) setResult({ url, status: 'online', servers });
      } catch {
        if (!cancelled) setResult({ url, status: 'offline', servers: [] });
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url, recheck]);
  return result?.url === url ? { status: result.status, servers: result.servers } : { status: 'checking', servers: [] };
}

async function gatewayServers(url: string): Promise<ServerOption[]> {
  try {
    const servers = await apiOn('').gatewayServers();
    return servers.map((server) => ({ id: server.id, label: `${server.host}:${server.port}`, release: server.release, ready: server.ready }));
  } catch (error) {
    if (!(error instanceof RpcError)) throw error;
    return [{ id: '', label: describeAddress(url) ?? url, release: null, ready: true }];
  }
}

/** Art printed into the mat, changing every few seconds: the starter decks' covers. */
function useRotatingArt() {
  const [covers, setCovers] = useState<StarterDeck['cover'][]>([]);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetch('/starter-decks/index.json')
      .then((response) => (response.ok ? response.json() : []))
      .then((starters: StarterDeck[]) => {
        if (!cancelled) setCovers(starters.map((starter) => starter.cover).sort(() => Math.random() - 0.5));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (covers.length < 2 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setIndex((value) => value + 1), ART_EVERY_MS);
    return () => clearInterval(timer);
  }, [covers.length]);
  return covers.length ? covers[index % covers.length] : null;
}
