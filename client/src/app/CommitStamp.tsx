import { APP_COMMIT, APP_VERSION, commitUrl, displayBaseVersion, extractCommit, shortCommit, SOURCE_REPO_URL } from './brand';
import styles from './CommitStamp.module.css';

export interface CommitStampProps {
  /** Optional prefix such as "Playmage" or "Version" shown before the version string. */
  prefix?: string;
  /** Compact layout for subtle footers and menus. */
  compact?: boolean;
  /** Override build version (defaults to APP_VERSION; useful in tests). */
  version?: string;
  /** Override client commit (defaults to APP_COMMIT; useful in tests). */
  commit?: string | null;
  /** Override where commits link (defaults to SOURCE_REPO_URL; null shows them as plain text). */
  repo?: string | null;
  /** Running server commit from serverInfo, shown as fallback or when it differs from the client commit. */
  serverCommit?: string | null;
  /** Running server version from serverInfo, used to extract a commit when serverCommit is absent. */
  serverVersion?: string | null;
}

/** Displays the running app version and its commit, linked to the source when the build names a repository (#619). */
export function CommitStamp({
  prefix,
  compact = false,
  version = APP_VERSION,
  commit = APP_COMMIT,
  repo = SOURCE_REPO_URL,
  serverCommit,
  serverVersion,
}: CommitStampProps) {
  const clientHash = extractCommit(commit, version);
  const serverHash = extractCommit(serverCommit, serverVersion);
  const primaryHash = clientHash ?? serverHash;
  const baseVersion = primaryHash ? displayBaseVersion(version) : version;
  const serverDiffers = Boolean(clientHash && serverHash && shortCommit(clientHash) !== shortCommit(serverHash));
  const label = [prefix, baseVersion].filter(Boolean).join(' ');

  return (
    <span className={[styles.stamp, compact ? styles.compact : ''].filter(Boolean).join(' ')}>
      {label && <span>{label}</span>}
      {primaryHash && (
        <>
          {label && <span aria-hidden="true">·</span>}
          <span>
            {!compact && 'commit '}
            <Commit hash={primaryHash} repo={repo} name="Running commit" />
          </span>
        </>
      )}
      {serverDiffers && serverHash && (
        <span>
          (server <Commit hash={serverHash} repo={repo} name="Server commit" />)
        </span>
      )}
    </span>
  );
}

function Commit({ hash, repo, name }: { hash: string; repo: string | null; name: string }) {
  const href = commitUrl(hash, repo);
  const label = `${name} ${shortCommit(hash)}`;
  if (!href) return <span className={styles.commit} title={hash} aria-label={label}>{shortCommit(hash)}</span>;
  return (
    <a className={styles.commit} href={href} target="_blank" rel="noreferrer" title={hash} aria-label={label}>
      {shortCommit(hash)}
    </a>
  );
}
