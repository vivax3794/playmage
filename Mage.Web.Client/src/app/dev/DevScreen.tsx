import { Link } from 'react-router-dom';
import { BOARD_SCENARIOS, SCENARIO_TOPICS } from '../../core/headless/boardScenarios';
import styles from './DevScreen.module.css';

type Page = { title: string; path: string; about: string; links?: { label: string; to: string }[] };

const PAGES: Page[] = [
  {
    title: 'Board',
    path: '/dev/board',
    about: 'A still board on the match stage: permanents changed from their printing, copies, face-down cards. Hover a card for the zoom.',
    links: [
      { label: 'Changed permanents', to: '/dev/board?scene=changed' },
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
  { title: 'Saved answers', path: '/dev/saved-answers', about: "A deck's Saved answers, seeded with every trigger the server boards below saw." },
  { title: 'Signature effects', path: '/dev/vfx', about: 'Every signature effect on a mock table.' },
  { title: 'Atelier lab', path: '/dev/atelier', about: 'Custom art treatments and WebGL finishes.' },
];

const SCENARIOS = new Map(BOARD_SCENARIOS.map((scenario) => [scenario.id, scenario]));

/** a scenario's saved boards, one link each */
function boards(id: string): { label: string; to: string }[] {
  return (SCENARIOS.get(id)?.steps ?? [])
    .flatMap((step) => ('capture' in step ? [step.capture] : []))
    .map((label, index) => ({ label, to: `/dev/capture?id=${id}&step=${index}` }));
}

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
        <header className={styles.head}>
          <h2>Boards from a real server</h2>
          <p>Saved by the board scenarios (core/headless/boardScenarios.ts) and drawn as the server sent them.</p>
        </header>
        <ul className={styles.pages}>
          {SCENARIO_TOPICS.map((topic) => (
            <li key={topic.title} className={styles.entry}>
              <h2>{topic.title}</h2>
              {topic.ids.map((id) => (
                <section key={id} className={styles.scenario}>
                  <h3><Link to={`/dev/capture?id=${id}`}>{SCENARIOS.get(id)?.title ?? id}</Link></h3>
                  <ul className={styles.links}>
                    {boards(id).map((link) => (
                      <li key={link.to}><Link className={styles.link} to={link.to}>{link.label}</Link></li>
                    ))}
                  </ul>
                </section>
              ))}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
