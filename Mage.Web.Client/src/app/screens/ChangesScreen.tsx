import { ArrowLeft } from 'lucide-react';
import { useId, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { registerMessages, useT, type MessageKey } from '../i18n';
import messages from '../i18n/en/changes';
import styles from './ChangesScreen.module.css';

registerMessages(messages);

/** A picture of the same board in Playmat's client and in this one (public/changes/<name>-before.jpg, -after.jpg). */
interface Change {
  title?: MessageKey;
  text?: MessageKey;
  picture?: { name: string; caption: MessageKey };
}

interface Section {
  title: MessageKey;
  changes: Change[];
}

/**
 * The pictures come from boards a real server sent (src/app/dev/captures), drawn by both clients; the script that takes
 * them lives with the fork's working notes, outside the repository.
 */
const SECTIONS: Section[] = [
  {
    title: 'changes.board',
    changes: [
      { title: 'changes.board.faces', text: 'changes.board.faces.text', picture: { name: 'busy-board', caption: 'changes.board.busy.caption' } },
      { picture: { name: 'board-faces', caption: 'changes.board.faces.caption' } },
      { title: 'changes.board.boxes', text: 'changes.board.boxes.text', picture: { name: 'walker-loyalty', caption: 'changes.board.boxes.loyalty' } },
      { picture: { name: 'walker-boxes', caption: 'changes.board.boxes.walker' } },
      { picture: { name: 'battle-defense', caption: 'changes.board.boxes.battle' } },
      { picture: { name: 'saga-chapter', caption: 'changes.board.boxes.saga' } },
      { title: 'changes.board.text', text: 'changes.board.text.text', picture: { name: 'zoom-rules', caption: 'changes.board.text.caption' } },
      { picture: { name: 'zoom-textless', caption: 'changes.board.text.textless' } },
    ],
  },
  {
    title: 'changes.shapes',
    changes: [
      { text: 'changes.shapes.board.text', picture: { name: 'shape-room', caption: 'changes.shapes.room.caption' } },
      { picture: { name: 'shape-flip', caption: 'changes.shapes.flip.caption' } },
      { text: 'changes.shapes.zoom.text', picture: { name: 'shape-zoom-split', caption: 'changes.shapes.split.caption' } },
      { text: 'changes.shapes.stack.text', picture: { name: 'shape-half-cast', caption: 'changes.shapes.half.caption' } },
      { picture: { name: 'shape-zoom-half', caption: 'changes.shapes.halfZoom.caption' } },
    ],
  },
  {
    title: 'changes.stack',
    changes: [
      { text: 'changes.stack.column.text', picture: { name: 'busy-stack', caption: 'changes.stack.column.caption' } },
      { picture: { name: 'stack-ability', caption: 'changes.stack.ability.caption' } },
      { picture: { name: 'stack-modes', caption: 'changes.stack.modes.caption' } },
      { text: 'changes.stack.pile.text', picture: { name: 'target-in-pile', caption: 'changes.stack.pile.caption' } },
      { text: 'changes.stack.resolve.text' },
    ],
  },
  {
    title: 'changes.mana',
    changes: [
      { text: 'changes.mana.plan.text' },
      { text: 'changes.mana.restricted.text' },
      { text: 'changes.mana.preview.text', picture: { name: 'pay-preview', caption: 'changes.mana.preview.caption' } },
    ],
  },
  {
    title: 'changes.choices',
    changes: [
      { text: 'changes.choices.triggers.text', picture: { name: 'trigger-order', caption: 'changes.choices.triggers.caption' } },
      { text: 'changes.choices.order.text' },
      { text: 'changes.choices.library.text', picture: { name: 'scry', caption: 'changes.choices.scry.caption' } },
      { text: 'changes.choices.remember.text' },
      { text: 'changes.choices.control.text' },
    ],
  },
];

/** Playmat's picture under this client's, cut where the slider is. */
function Compare({ picture, label }: { picture: string; label: string }) {
  const t = useT();
  const [split, setSplit] = useState(50);
  return (
    <figure className={styles.compare} style={{ '--split': `${split}%` } as CSSProperties}>
      <div className={styles.pictures}>
        <img src={`/changes/${picture}-before.jpg`} alt={`${t('changes.before')}: ${label}`} loading="lazy" />
        <img className={styles.after} src={`/changes/${picture}-after.jpg`} alt={`${t('changes.after')}: ${label}`} loading="lazy" />
        <span className={styles.handle} aria-hidden="true" />
      </div>
      <input
        className={styles.slider}
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(event) => setSplit(Number(event.target.value))}
        aria-label={t('changes.compare', { title: label })}
      />
      <figcaption className={styles.sides}>
        <span>{t('changes.before')}</span>
        <span className={styles.caption}>{label}</span>
        <span>{t('changes.after')}</span>
      </figcaption>
    </figure>
  );
}

/** What this fork changes from Playmat's client, with pictures of the same boards in both. Readable before signing in. */
export function ChangesScreen() {
  const navigate = useNavigate();
  const t = useT();
  const aiId = useId();
  return (
    <main className={styles.page}>
      <div className={styles.column}>
        <button type="button" className={styles.back} onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
          <ArrowLeft size={16} aria-hidden="true" /> {t('changes.back')}
        </button>
        <h1 className={styles.title}>{t('changes.title')}</h1>
        <p className={styles.lede}>{t('changes.lede')}</p>
        <aside className={styles.ai} aria-labelledby={aiId}>
          <h2 id={aiId}>{t('changes.ai')}</h2>
          <p>{t('changes.ai.text')}</p>
        </aside>

        {SECTIONS.map((section) => (
          <section key={section.title} className={styles.section} aria-labelledby={`changes-${section.title}`}>
            <h2 id={`changes-${section.title}`}>{t(section.title)}</h2>
            {section.changes.map((change) => (
              <div key={change.picture?.name ?? change.text} className={styles.change}>
                {change.title && <h3>{t(change.title)}</h3>}
                {change.text && <p>{t(change.text)}</p>}
                {change.picture && <Compare picture={change.picture.name} label={t(change.picture.caption)} />}
              </div>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
