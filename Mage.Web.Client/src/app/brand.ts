/**
 * Product name shown in the UI. It is a build setting: VITE_APP_NAME, "Playmage" when unset. The page title in
 * index.html reads the same variable.
 */
export const APP_NAME = (import.meta.env.VITE_APP_NAME as string | undefined)?.trim() || 'Playmage';

/**
 * The version players see (About, the Settings footer): VITE_APP_VERSION, the release tag (v1.2.3) or
 * sha-<7> the image workflow builds with; "dev" for any other build.
 */
export const APP_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined)?.trim() || 'dev';

/** Where this build's source is published (VITE_SOURCE_REPO, a GitHub repository URL); commits link there when set. */
export const SOURCE_REPO_URL = (import.meta.env.VITE_SOURCE_REPO as string | undefined)?.trim().replace(/\/+$/, '') || null;

const COMMIT_HEX = /^[0-9a-f]{7,40}$/i;
const COMMIT_IN_VERSION = /(?:^sha-|\+)([0-9a-f]{7,40})$/i;

/** Extracts a git commit hex string from a raw commit value or a build version like v0.4.0+62dc7bc or sha-62dc7bc. */
export function extractCommit(rawCommit?: string | null, version?: string | null): string | null {
  const direct = rawCommit?.trim();
  if (direct && COMMIT_HEX.test(direct)) return direct.toLowerCase();
  const match = version ? COMMIT_IN_VERSION.exec(version.trim()) : null;
  return match ? match[1].toLowerCase() : null;
}

/** Strips a trailing +<sha> or sha-<sha> when the commit hash is already shown separately. */
export function displayBaseVersion(version: string): string {
  const trimmed = version.trim();
  if (/^sha-[0-9a-f]{7,40}$/i.test(trimmed)) return '';
  return trimmed.replace(/\+[0-9a-f]{7,40}$/i, '');
}

/** The git commit this web client was built from (VITE_APP_COMMIT, or parsed from VITE_APP_VERSION), or null in dev. */
export const APP_COMMIT = extractCommit(import.meta.env.VITE_APP_COMMIT as string | undefined, APP_VERSION);

export function shortCommit(commit: string): string {
  return commit.slice(0, 7);
}

export function commitUrl(commit: string, repo: string | null = SOURCE_REPO_URL): string | null {
  return repo ? `${repo}/commit/${commit}` : null;
}

/**
 * Where the site lives, for links people share (table invites, the deck bookmarklet). The page's own origin on the
 * web; the packaged app runs from https://localhost, so its build names the site (VITE_PUBLIC_ORIGIN).
 */
export const PUBLIC_ORIGIN = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined)?.trim().replace(/\/+$/, '')
  || (typeof window === 'undefined' ? '' : window.location.origin);
