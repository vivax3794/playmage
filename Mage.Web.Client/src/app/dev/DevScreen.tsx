import { Link } from 'react-router-dom';
import { BOARD_SCENARIOS } from '../../core/headless/boardScenarios';
import styles from './DevScreen.module.css';

type Page = { title: string; path: string; about: string; links?: { label: string; to: string }[] };

const PAGES: Page[] = [
  {
    title: 'Board',
    path: '/dev/board',
    about: 'A still board on the match stage: permanents changed from their printing, copies, face-down cards. Hover a card for the zoom.',
    links: [
      { label: 'Changed permanents', to: '/dev/board?scene=changed' },
      { label: 'Gallery of generated cards', to: '/dev/board?gallery=260' },
      { label: 'Gallery, small', to: '/dev/board?gallery=160' },
    ],
  },
  {
    title: 'Combat',
    path: '/dev/combat',
    about: 'Scripted attacks and damage, played like a replay. The bar at the top replays any scene and switches fancy or plain effects.',
    links: [
      'Planeswalker (dies)',
      'Planeswalker (survives)',
      'Double strike (two steps)',
      'Double strike (one update)',
      'Two blockers + trample',
      'Lifelink + deathtouch',
      'Hit weights',
      'Lethal',
      'Indestructible + infect',
      'Alpha strike (8)',
      'Board: land, token, counters, walker',
    ].map((scene) => ({ label: scene, to: `/dev/combat?scene=${encodeURIComponent(scene)}` })),
  },
  ...BOARD_SCENARIOS.map((scenario) => ({
    title: scenario.title,
    path: `/dev/capture?id=${scenario.id}`,
    about: 'Boards a real server sent, saved by the board scenarios (core/headless/boardScenarios.ts).',
    links: scenario.steps
      .flatMap((step) => ('capture' in step ? [step.capture] : []))
      .map((label, index) => ({ label, to: `/dev/capture?id=${scenario.id}&step=${index}` })),
  })),
  { title: 'Signature effects', path: '/dev/vfx', about: 'Every signature effect on a mock table.' },
  { title: 'Atelier lab', path: '/dev/atelier', about: 'Custom art treatments and WebGL finishes.' },
];

/** Dev builds only (/dev): the dev scenes, each a page that needs no server or game. */
export function DevScreen() {
  return (
    <main className={styles.page}>
      <div className={styles.column}>
        <header className={styles.head}>
          <h1>Dev scenes</h1>
          <p>Only in dev builds.</p>
        </header>
        <ul className={styles.pages}>
          {PAGES.map((page) => (
            <li key={page.path} className={styles.entry}>
              <h2><Link to={page.path}>{page.title}</Link></h2>
              <p>{page.about}</p>
              {page.links && (
                <ul className={styles.links}>
                  {page.links.map((link) => (
                    <li key={link.to}><Link className={styles.link} to={link.to}>{link.label}</Link></li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
