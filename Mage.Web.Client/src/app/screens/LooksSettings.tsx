import { useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import type { PlayerLook } from '../../protocol/generated/views';
import { api } from '../connection';
import { useI18n, useT, type MessageKey } from '../i18n';
import { Art } from '../looks/Art';
import { contrastingSleeve, useDefaultSleeve, useLooks, type LookSide } from '../looks/looks';
import { SleevePicker } from '../looks/SleevePicker';
import { clothOf, clothSwatch, MAT_CLOTHS, shadeOf, type MatCloth } from '../match/playmats';
import { useSettings, type PlaySettings } from '../stores/settings';
import { Button } from '../ui/Button';
import { DEFAULT_SLEEVE } from '../ui/sleeves';
import { catalogItem, catalogName, useCatalog } from '../ui/cosmeticsCatalog';
import styles from './LooksSettings.module.css';

type Section = 'sleeve' | 'table';

const SECTIONS: { id: Section; label: MessageKey }[] = [
  { id: 'sleeve', label: 'settings.looks.sleeve' },
  { id: 'table', label: 'settings.looks.table' },
];

/** Settings, Looks: sleeves, for your side or for every opponent, and the table, one for everyone. */
export function LooksSettings() {
  const t = useT();
  const [side, setSide] = useState<LookSide>('mine');
  const [section, setSection] = useState<Section>('sleeve');
  const look = useLooks((state) => state[side]);
  const choose = (patch: Partial<PlayerLook>) => useLooks.getState().choose(side, patch);
  const shelf = { side, look, choose };

  return (
    <div className={styles.looks}>
      <p className={styles.intro}>{t(section === 'table' ? 'settings.looks.table.intro' : 'settings.looks.intro')}</p>
      {section !== 'table' && (
        <div className={styles.sides} role="radiogroup" aria-label={t('settings.looks.side')}>
          {(['mine', 'theirs'] as const).map((one) => (
            <button key={one} type="button" role="radio" aria-checked={side === one} onClick={() => setSide(one)}>
              {t(one === 'mine' ? 'settings.looks.side.mine' : 'settings.looks.side.theirs')}
            </button>
          ))}
        </div>
      )}
      <div className={styles.sections} role="tablist" aria-label={t('settings.looks.sections')}>
        {SECTIONS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`looks-tab-${id}`}
            aria-selected={section === id}
            aria-controls="looks-panel"
            className={styles.section}
            onClick={() => setSection(id)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <div id="looks-panel" role="tabpanel" aria-labelledby={`looks-tab-${section}`} className={styles.panel}>
        {section === 'sleeve' && <SleeveShelf {...shelf} />}
        {section === 'table' && <TableShelf />}
      </div>
    </div>
  );
}

interface ShelfProps {
  side: LookSide;
  look: PlayerLook;
  choose(patch: Partial<PlayerLook>): void;
}

/** "None" or "Default" at the head of a shelf. */
function PlainTile({ on, label, onPick, children }: { on: boolean; label: string; onPick(): void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={styles.tile} onClick={onPick}>
      <span className={styles.preview} aria-hidden="true">{children}</span>
      <span className={styles.name}>{label}</span>
    </button>
  );
}

function Shelf({ id, title, note, children }: { id: string; title?: string; note?: string; children?: ReactNode }) {
  return (
    <section className={styles.shelf} aria-labelledby={title ? `looks-${id}` : undefined}>
      {title && <h3 id={`looks-${id}`}>{title}</h3>}
      {note && <p className={styles.note}>{note}</p>}
      {children}
    </section>
  );
}

/** Your default sleeve (a deck can have its own), or the opponents' sleeve. */
function SleeveShelf({ side, look, choose }: ShelfProps) {
  const t = useT();
  const mySleeve = useDefaultSleeve();
  return (
    <Shelf id="sleeve" note={side === 'mine' ? t('settings.looks.sleeve.mine') : undefined}>
      <SleevePicker
        value={look.sleeve}
        onPick={(sleeve) => choose({ sleeve })}
        unset={{ sleeve: side === 'mine' ? DEFAULT_SLEEVE : contrastingSleeve(mySleeve), label: t('settings.looks.default') }}
        label={t('settings.looks.sleeve')}
      />
    </Shelf>
  );
}

/** A cloth's swatch, with its painting when it has one and the painting is shown. */
function ClothSwatch({ cloth, painted = true }: { cloth: MatCloth; painted?: boolean }) {
  return (
    <span className={styles.cloth} style={clothSwatch(cloth)}>
      {painted && cloth.career && <Art kind="playmat" id={cloth.id} size={56} className={styles.clothPrint} />}
    </span>
  );
}

const TABLE_ARTS = [
  ['painting', 'settings.looks.art.painting'],
  ['deck', 'settings.playmat.art.deck'],
  ['card', 'settings.playmat.art.card'],
  ['none', 'settings.playmat.art.none'],
] as const;

/** The table, the same for every seat: your cloth, the opponents' half, and the art printed across both. */
function TableShelf() {
  const t = useT();
  const locale = useI18n((state) => state.locale);
  const settings = useSettings((state) => state.settings);
  const update = useSettings((state) => state.update);
  useCatalog();
  const mine = clothOf(settings.matCloth);
  const nameOf = (cloth: MatCloth) => {
    const item = cloth.career ? catalogItem('playmat', cloth.id) : undefined;
    return item ? catalogName(item, locale) : t(`settings.playmat.cloth.${cloth.id}` as MessageKey);
  };
  const art = settings.matArt === 'painting' && !mine.career ? 'deck' : settings.matArt;

  return (
    <>
      <Shelf id="cloth" title={t('settings.looks.cloth')}>
        <div className={styles.tiles} role="radiogroup" aria-labelledby="looks-cloth">
          {MAT_CLOTHS.map((cloth) => (
            <PlainTile key={cloth.id} on={mine.id === cloth.id} label={nameOf(cloth)} onPick={() => update({ matCloth: cloth.id })}>
              <ClothSwatch cloth={cloth} />
            </PlainTile>
          ))}
        </div>
      </Shelf>
      <Shelf id="their-cloth" title={t('settings.looks.theirCloth')} note={t('settings.looks.theirCloth.note')}>
        <div className={styles.tiles} role="radiogroup" aria-labelledby="looks-their-cloth">
          <PlainTile on={settings.theirCloth === 'same'} label={t('settings.looks.theirCloth.same')} onPick={() => update({ theirCloth: 'same' })}>
            <ClothSwatch cloth={mine} />
          </PlainTile>
          <PlainTile on={settings.theirCloth === 'shade'} label={t('settings.looks.theirCloth.shade')} onPick={() => update({ theirCloth: 'shade' })}>
            <ClothSwatch cloth={shadeOf(mine)} painted={false} />
          </PlainTile>
          {MAT_CLOTHS.filter((cloth) => cloth.id !== mine.id).map((cloth) => (
            <PlainTile key={cloth.id} on={settings.theirCloth === cloth.id} label={nameOf(cloth)} onPick={() => update({ theirCloth: cloth.id })}>
              <ClothSwatch cloth={cloth} painted={false} />
            </PlainTile>
          ))}
        </div>
      </Shelf>
      <Shelf id="art" title={t('settings.playmat.art')} note={t('settings.looks.art.note')}>
        <select
          className={styles.select}
          value={art === 'card' && !settings.matCard ? 'deck' : art}
          aria-label={t('settings.playmat.art')}
          onChange={(event) => update({ matArt: event.target.value as PlaySettings['matArt'] })}
        >
          {TABLE_ARTS.map(([value, key]) => (
            <option key={value} value={value} disabled={(value === 'card' && !settings.matCard) || (value === 'painting' && !mine.career)}>
              {value === 'card' && settings.matCard?.name ? `${t(key)}: ${settings.matCard.name}` : t(key)}
            </option>
          ))}
        </select>
        <MatCardForm />
      </Shelf>
    </>
  );
}

/** Choose a card whose art is printed across the table. */
function MatCardForm() {
  const t = useT();
  const matCard = useSettings((state) => state.settings.matCard);
  const update = useSettings((state) => state.update);
  const [name, setName] = useState(matCard?.name ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const listId = useId();
  const typed = name.trim();
  const suggestions = useQuery({
    queryKey: ['playmat-names', typed.toLowerCase()],
    queryFn: () => api.searchCards({ nameContains: typed, uniqueNames: true, count: 12, start: 0 }),
    enabled: typed.length >= 3,
    staleTime: 60_000,
  });

  async function chooseCard() {
    setProblem(null);
    const found = await api.searchCards({ name: typed, uniqueNames: true, count: 1, start: 0 }).catch(() => []);
    const card = found[0];
    if (!card?.expansionSetCode || !card.cardNumber) {
      setProblem(t('settings.playmat.card.missing', { name: typed }));
      return;
    }
    update({ matArt: 'card', matCard: { name: card.name, setCode: card.expansionSetCode, cardNumber: card.cardNumber } });
  }

  return (
    <form
      className={styles.cardForm}
      onSubmit={(event) => {
        event.preventDefault();
        if (typed) void chooseCard();
      }}
    >
      <label className={styles.note} htmlFor={`${listId}-input`}>{t('settings.playmat.card')}</label>
      <div className={styles.cardRow}>
        <input
          id={`${listId}-input`}
          className={styles.select}
          value={name}
          list={listId}
          autoComplete="off"
          placeholder={t('settings.playmat.card.placeholder')}
          onChange={(event) => setName(event.target.value)}
        />
        <datalist id={listId}>
          {(suggestions.data ?? []).map((card) => <option key={card.name} value={card.name} />)}
        </datalist>
        <Button type="submit" variant="print" disabled={!typed}>{t('settings.playmat.card.use')}</Button>
      </div>
      {problem && <p className={styles.note} role="alert">{problem}</p>}
    </form>
  );
}

