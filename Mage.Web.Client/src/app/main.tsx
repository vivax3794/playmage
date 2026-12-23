import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import * as Tooltip from '@radix-ui/react-tooltip';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useNavigate } from 'react-router-dom';
import './styles/base.css';
import { installGlobalErrorHandlers } from '../core/telemetry/reporter';
import { AppShell } from './AppShell';
import { i18nReady } from './i18n';
import { queryClient } from './queries';
import { ImportRoute } from './decks/import/ImportRoute';
import { LoginScreen } from './screens/LoginScreen';
import { RequestDialog } from './RequestDialog';
import { RouteError } from './screens/RouteError';
import { useEvents } from './stores/events';
import { useGames } from './stores/games';
import { usePlay } from './stores/play';
import { useSession } from './stores/session';
import './stores/lobby';
import './stores/settings';
import './stores/social';
import './stores/toasts';
import { imageResolver } from '../core/images/useCardImage';

/** Screens that need a signed-in player; also opens games when the server starts them. */
function SignedIn() {
  const phase = useSession((state) => state.phase);
  const navigate = useNavigate();
  const latestGameId = useGames((state) => state.latestGameId);
  const location = useLocation();

  useEffect(() => {
    if (!latestGameId) return;
    usePlay.setState({ phase: 'idle', tableId: null });
    navigate(`/game/${latestGameId}`);
  }, [latestGameId, navigate]);

  // drafts, deck building and tournaments move the player along as the server advances them
  const redirect = useEvents((state) => state.redirect);
  useEffect(() => {
    if (!redirect) return;
    useEvents.getState().clearRedirect();
    navigate(redirect);
  }, [redirect, navigate]);

  // come back here after signing in
  if (phase !== 'signedIn') return <Navigate to="/login" replace state={{ from: location.pathname + location.search + location.hash }} />;
  return (
    <>
      <Outlet />
      <RequestDialog />
    </>
  );
}

// uncaught errors and unhandled rejections are reported (to the console) and kept for debugging
installGlobalErrorHandlers();

// installable app with an offline shell; the dev server has no service worker
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void import('./pwa').then((m) => m.registerServiceWorker()));
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginScreen /> },
  // credits and legal notices, readable before signing in
  { path: '/about', lazy: () => import('./screens/AboutScreen').then((m) => ({ Component: m.AboutScreen })) },
  { path: '/changes', lazy: () => import('./screens/ChangesScreen').then((m) => ({ Component: m.ChangesScreen })) },
  // dev builds only: every signature effect on a mock table (#226)
  ...(import.meta.env.DEV ? [{ path: '/dev/vfx', lazy: () => import('./dev/VfxGallery').then((m) => ({ Component: m.VfxGallery })) }] : []),
  // dev builds only: combat and board effects on a scripted match (#413)
  ...(import.meta.env.DEV ? [{ path: '/dev/combat', lazy: () => import('./dev/CombatScene').then((m) => ({ Component: m.CombatScene })) }] : []),
  // dev builds only: permanents changed from their printing, on a still board
  ...(import.meta.env.DEV ? [{ path: '/dev/board', lazy: () => import('./dev/BoardScene').then((m) => ({ Component: m.BoardScene })) }] : []),
  // dev builds only: boards a real server sent, saved by the board scenarios
  ...(import.meta.env.DEV ? [{ path: '/dev/capture', lazy: () => import('./dev/CaptureScene').then((m) => ({ Component: m.CaptureScene })) }] : []),
  // dev builds only: a deck's Saved answers, seeded with the triggers the board scenarios saw
  ...(import.meta.env.DEV ? [{ path: '/dev/saved-answers', lazy: () => import('./dev/SavedAnswersScene').then((m) => ({ Component: m.SavedAnswersScene })) }] : []),
  {
    element: <SignedIn />,
    errorElement: <RouteError />,
    children: [
      // the heavier screens load when first opened
      { path: '/game/:gameId', lazy: () => import('./screens/GameScreen').then((m) => ({ Component: m.GameScreen })) },
      { path: '/draft/:draftId', lazy: () => import('./events/DraftScreen').then((m) => ({ Component: m.DraftScreen })) },
      { path: '/build/:tableId', lazy: () => import('./events/BuildScreen').then((m) => ({ Component: m.BuildScreen })) },
      {
        element: <AppShell />,
        errorElement: <RouteError />,
        children: [
          { path: '/', element: <Navigate to="/tables" replace /> },
          { path: '/decks', lazy: () => import('./screens/DecksScreen').then((m) => ({ Component: m.DecksScreen })) },
          { path: '/import', element: <ImportRoute /> },
          { path: '/decks/:deckId', lazy: () => import('./decks/DeckBuilderScreen').then((m) => ({ Component: m.DeckBuilderScreen })) },
          { path: '/events', lazy: () => import('./screens/EventsScreen').then((m) => ({ Component: m.EventsScreen })) },
          { path: '/event/:tournamentId', lazy: () => import('./events/EventScreen').then((m) => ({ Component: m.EventScreen })) },
          { path: '/tables', lazy: () => import('./screens/TablesScreen').then((m) => ({ Component: m.TablesScreen })) },
          // an invite link; signing in first comes back here
          { path: '/join/:tableId', lazy: () => import('./screens/JoinScreen').then((m) => ({ Component: m.JoinScreen })) },
          { path: '/guide', lazy: () => import('./screens/GuideScreen').then((m) => ({ Component: m.GuideScreen })) },
          { path: '/history', lazy: () => import('./history/HistoryScreen').then((m) => ({ Component: m.HistoryScreen })) },
          // dev builds only: a list of the dev scenes
          ...(import.meta.env.DEV ? [{ path: '/dev', lazy: () => import('./dev/DevScreen').then((m) => ({ Component: m.DevScreen })) }] : []),
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);

/** How long the first paint waits for the stored picture links; past it, cards learn their pictures as they arrive. */
const PICTURE_LINKS_WAIT_MS = 400;
const resolver = imageResolver();
// kick off /data/scryfall-links.json immediately in parallel with IndexedDB hydration
resolver.linksLoaded();
const pictureLinks = Promise.race([resolver.ready, new Promise<void>((resolve) => setTimeout(resolve, PICTURE_LINKS_WAIT_MS))]);

// controller support loads on first gamepad connection, keeping the initial bundle lean for other inputs
if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
  let gamepadLoaded = false;
  const bootGamepad = () => {
    if (gamepadLoaded) return;
    gamepadLoaded = true;
    void import('./ui/gamepad').then((module) => module.startGamepad());
  };
  window.addEventListener('gamepadconnected', bootGamepad, { once: true });
  try {
    if (navigator.getGamepads().some(Boolean)) bootGamepad();
  } catch {
    // restricted browsing contexts can refuse getGamepads()
  }
}

// a Spanish (or other non-English) player's catalog loads first, so the first paint is already in their language; and
// the picture links stored on this device, so a card already seen shows its picture on the first frame, not a blank
void Promise.all([i18nReady, pictureLinks]).then(() => {
  void import('./ui/globalKeybinds').then((module) => module.startGlobalKeybinds());
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider delayDuration={300}>
        <RouterProvider router={router} />
      </Tooltip.Provider>
    </QueryClientProvider>
  </StrictMode>,
);
});
