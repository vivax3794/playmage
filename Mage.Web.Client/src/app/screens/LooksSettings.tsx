import { useQuery } from '@tanstack/react-query';
import { Crown, Stamp } from 'lucide-react';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import type { CareerCatalogItem, PlayerLook } from '../../protocol/generated/views';
import { api } from '../connection';
import { useI18n, useT, type MessageKey } from '../i18n';
import { Art } from '../looks/Art';
import { PlateFrame } from '../looks/PlateFrame';
import { contrastingSleeve, useDefaultSleeve, useLooks, type LookSide } from '../looks/looks';
import { SleevePicker } from '../looks/SleevePicker';
import { clothOf, clothSwatch, MAT_CLOTHS, shadeOf, type MatCloth } from '../match/playmats';
import { useSettings, type PlaySettings } from '../stores/settings';
import { Button } from '../ui/Button';
import { DEFAULT_SLEEVE } from '../ui/sleeves';
import { catalogItem, catalogName, catalogOf, rarityOf, RARITY_COLORS, useCatalog, type CatalogKind } from '../ui/cosmeticsCatalog';
import styles from './LooksSettings.module.css';

type Section = 'avatar' | 'frame' | 'sleeve' | 'table' | 'battlefield';

const SECTIONS: { id: Section; label: MessageKey }[] = [
  { id: 'avatar', label: 'settings.looks.avatar' },
  { id: 'frame', label: 'settings.looks.frame' },
  { id: 'sleeve', label: 'settings.looks.sleeve' },
  { id: 'table', label: 'settings.looks.table' },
  { id: 'battlefield', label: 'settings.looks.battlefield' },
];

/**
 * Settings, Looks: every piece of the cosmetics catalog. Seat pieces are chosen for your side or for every opponent;
 * the table is one for everyone.
 */
export function LooksSettings() {
  const t = useT();
  const [side, setSide] = useState<LookSide>('mine');
  const [section, setSection] = useState<Section>('avatar');
  const look = useLooks((state) => state[side]);
  const catalog = useCatalog();
  const choose = (patch: Partial<PlayerLook>) => useLooks.getState().choose(side, patch);
  const shelf = { side, look, catalog, choose };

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
        {section === 'avatar' && <AvatarShelf {...shelf} />}
        {section === 'frame' && <FrameShelf {...shelf} />}
        {section === 'sleeve' && <SleeveShelf {...shelf} />}
        {section === 'table' && <TableShelf />}
        {section === 'battlefield' && <BattlefieldShelf {...shelf} />}
      </div>
    </div>
  );
}

interface ShelfProps {
  side: LookSide;
  look: PlayerLook;
  catalog: readonly CareerCatalogItem[];
  choose(patch: Partial<PlayerLook>): void;
}

/** One catalog piece: its picture, name and rarity. */
function Tile({ item, on, onPick, children }: { item: CareerCatalogItem; on: boolean; onPick(): void; children: ReactNode }) {
  const locale = useI18n((state) => state.locale);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      className={styles.tile}
      style={{ '--rarity': RARITY_COLORS[rarityOf(item)] } as CSSProperties}
      onClick={onPick}
    >
      <span className={styles.preview} aria-hidden="true">{children}</span>
      <span className={styles.name}>{catalogName(item, locale)}</span>
    </button>
  );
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

/** A catalog avatar: its painting, or its drawn crest. */
function AvatarPicture({ item }: { item: CareerCatalogItem | undefined }) {
  const crest = item?.path ? (
    <span className={styles.crest} style={{ '--crest-light': item.light ?? '#7a7466', '--crest-dark': item.dark ?? '#22201b' } as CSSProperties}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={item.path} />
      </svg>
    </span>
  ) : <span className={styles.crest} aria-hidden="true" />;
  return item?.id ? <Art kind="avatar" id={item.id} size={56} className={styles.avatar} fallback={crest} /> : crest;
}

function AvatarShelf({ look, catalog, choose }: ShelfProps) {
  const t = useT();
  return (
    <Shelf id="avatar">
      <div className={styles.tiles} role="radiogroup" aria-label={t('settings.looks.avatar')}>
        <PlainTile on={!look.avatar} label={t('settings.looks.none')} onPick={() => choose({ avatar: undefined })}>
          <AvatarPicture item={undefined} />
        </PlainTile>
        {catalogOf('avatar', catalog).map((item) => (
          <Tile key={item.id} item={item} on={look.avatar === item.id} onPick={() => choose({ avatar: item.id })}>
            <AvatarPicture item={item} />
          </Tile>
        ))}
      </div>
    </Shelf>
  );
}

function FrameShelf({ look, catalog, choose }: ShelfProps) {
  const t = useT();
  const avatarItem = catalog.find((item) => item.kind === 'avatar' && item.id === look.avatar);
  const avatar = <AvatarPicture item={avatarItem} />;
  return (
    <>
      <Shelf id="frame" title={t('settings.looks.frame.plate')}>
        <div className={styles.tiles} role="radiogroup" aria-labelledby="looks-frame">
          <PlainTile on={!look.frame} label={t('settings.looks.none')} onPick={() => choose({ frame: undefined })}>{avatar}</PlainTile>
          {catalogOf('frame', catalog).map((item) => (
            <Tile key={item.id} item={item} on={look.frame === item.id} onPick={() => choose({ frame: item.id })}>
              <PlateFrame frame={item.id}>{avatar}</PlateFrame>
            </Tile>
          ))}
        </div>
      </Shelf>
      <Shelf id="cmdframe" title={t('settings.looks.frame.command')}>
        <div className={styles.tiles} role="radiogroup" aria-labelledby="looks-cmdframe">
          <PlainTile on={!look.commandFrame} label={t('settings.looks.default')} onPick={() => choose({ commandFrame: undefined })}>
            <span className={styles.cmdPlain} aria-hidden="true"><Crown size={18} /></span>
          </PlainTile>
          {catalogOf('cmdframe', catalog).map((item) => (
            <Tile key={item.id} item={item} on={look.commandFrame === item.id} onPick={() => choose({ commandFrame: item.id })}>
              <span
                className={styles.cmd}
                style={{ '--cmd-ring': item.ring ?? '#e2c27a', '--cmd-accent': item.accent ?? '#9e7328' } as CSSProperties}
                aria-hidden="true"
              >
                <Crown size={20} />
              </span>
            </Tile>
          ))}
        </div>
      </Shelf>
    </>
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

const SPECKS = [[12, 8], [52, 10], [14, 33], [50, 32]];

type BattlefieldKind = CatalogKind & ('arrow' | 'spark' | 'stamp');

const BATTLEFIELD: { kind: BattlefieldKind; title: MessageKey }[] = [
  { kind: 'arrow', title: 'settings.looks.arrow' },
  { kind: 'spark', title: 'settings.looks.spark' },
  { kind: 'stamp', title: 'settings.looks.stamp' },
];

function BattlefieldSample({ kind, item }: { kind: BattlefieldKind; item?: CareerCatalogItem }) {
  const paint = item?.color ?? 'var(--ink-soft)';
  if (kind === 'arrow') {
    return (
      <svg className={styles.sample} viewBox="0 0 64 40" aria-hidden="true">
        <path d="M6 34C18 10 38 6 54 10" fill="none" stroke={paint} strokeWidth="4" strokeLinecap="round" />
        <path d="M46 3l12 7-11 9" fill="none" stroke={paint} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'spark') {
    return (
      <svg className={styles.sample} viewBox="0 0 64 40" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => {
          const angle = (index / 8) * Math.PI * 2;
          return <line key={index} x1={32 + 6 * Math.cos(angle)} y1={20 + 6 * Math.sin(angle)} x2={32 + 16 * Math.cos(angle)} y2={20 + 16 * Math.sin(angle)} stroke={paint} strokeWidth="2.5" strokeLinecap="round" />;
        })}
        {SPECKS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2" fill={paint} />)}
      </svg>
    );
  }
  const drawn = <Stamp size={32} aria-hidden="true" />;
  return item?.id ? <Art kind="stamp" id={item.id} size={52} fallback={drawn} /> : drawn;
}

function BattlefieldShelf({ look, catalog, choose }: ShelfProps) {
  const t = useT();
  return (
    <>
      {BATTLEFIELD.map(({ kind, title }) => (
        <Shelf key={kind} id={kind} title={t(title)}>
          <div className={styles.tiles} role="radiogroup" aria-labelledby={`looks-${kind}`}>
            <PlainTile on={!look[kind]} label={t('settings.looks.default')} onPick={() => choose({ [kind]: undefined })}>
              <BattlefieldSample kind={kind} />
            </PlainTile>
            {catalogOf(kind, catalog).map((item) => (
              <Tile key={item.id} item={item} on={look[kind] === item.id} onPick={() => choose({ [kind]: item.id })}>
                <BattlefieldSample kind={kind} item={item} />
              </Tile>
            ))}
          </div>
        </Shelf>
      ))}
    </>
  );
}
