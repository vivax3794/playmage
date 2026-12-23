import { Crown, Stamp } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { CareerCatalogItem, PlayerLook } from '../../protocol/generated/views';
import { useI18n, useT, type MessageKey } from '../i18n';
import { Art } from '../looks/Art';
import { PlateFrame } from '../looks/PlateFrame';
import { useLooks, type LookSide } from '../looks/looks';
import { clothOf, clothSwatch } from '../match/playmats';
import { resolveCardStyle } from '../ui/cardStyles';
import { CardFace } from '../ui/CardFace';
import { catalogName, catalogOf, rarityOf, RARITY_COLORS, useCatalog, type CatalogKind } from '../ui/cosmeticsCatalog';
import { LandStyleContext, PAINTED_STYLE } from '../ui/landStyles';
import { TiltCard } from '../ui/cardTreatments/TiltCard';
import { FINISH_LABELS, TREATMENT_LABELS } from '../ui/cardTreatments/types';
import styles from './LooksSettings.module.css';

type Section = 'avatar' | 'frame' | 'table' | 'battlefield' | 'lands' | 'cardStyles';

const SECTIONS: { id: Section; label: MessageKey }[] = [
  { id: 'avatar', label: 'settings.looks.avatar' },
  { id: 'frame', label: 'settings.looks.frame' },
  { id: 'table', label: 'settings.looks.table' },
  { id: 'battlefield', label: 'settings.looks.battlefield' },
  { id: 'lands', label: 'settings.looks.lands' },
  { id: 'cardStyles', label: 'settings.looks.cardStyles' },
];

/** Settings, Looks: every piece of the cosmetics catalog, worn by your side or by every opponent. */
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
      <p className={styles.intro}>{t('settings.looks.intro')}</p>
      <div className={styles.sides} role="radiogroup" aria-label={t('settings.looks.side')}>
        {(['mine', 'theirs'] as const).map((one) => (
          <button key={one} type="button" role="radio" aria-checked={side === one} onClick={() => setSide(one)}>
            {t(one === 'mine' ? 'settings.looks.side.mine' : 'settings.looks.side.theirs')}
          </button>
        ))}
      </div>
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
        {section === 'table' && <TableShelf {...shelf} />}
        {section === 'battlefield' && <BattlefieldShelf {...shelf} />}
        {section === 'lands' && <LandShelf {...shelf} />}
        {section === 'cardStyles' && <CardStyleShelf {...shelf} />}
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

/** Sleeves and playmats: your own come from the deck and the Playmat tab, so only opponents' are picked here. */
function TableShelf({ side, look, catalog, choose }: ShelfProps) {
  const t = useT();
  if (side === 'mine') {
    return (
      <>
        <Shelf id="sleeve" title={t('settings.looks.sleeve')} note={t('settings.looks.sleeve.mine')} />
        <Shelf id="cloth" title={t('settings.looks.cloth')} note={t('settings.looks.cloth.mine')} />
      </>
    );
  }
  return (
    <>
      <Shelf id="sleeve" title={t('settings.looks.sleeve')}>
        <div className={styles.tiles} role="radiogroup" aria-labelledby="looks-sleeve">
          <PlainTile on={!look.sleeve} label={t('settings.looks.default')} onPick={() => choose({ sleeve: undefined })}>
            <span className={styles.card}><CardFace card={{ name: '' }} hidden size="normal" /></span>
          </PlainTile>
          {catalogOf('sleeve', catalog).map((item) => (
            <Tile key={item.id} item={item} on={look.sleeve === item.id} onPick={() => choose({ sleeve: item.id })}>
              <span className={styles.card}><CardFace card={{ name: '' }} hidden sleeve={item.color} size="normal" /></span>
            </Tile>
          ))}
        </div>
      </Shelf>
      <Shelf id="cloth" title={t('settings.looks.cloth')}>
        <div className={styles.tiles} role="radiogroup" aria-labelledby="looks-cloth">
          <PlainTile on={!look.cloth} label={t('settings.looks.default')} onPick={() => choose({ cloth: undefined })}>
            <span className={styles.cloth} style={clothSwatch(clothOf(undefined))} />
          </PlainTile>
          {catalogOf('playmat', catalog).map((item) => (
            <Tile key={item.id} item={item} on={look.cloth === item.id} onPick={() => choose({ cloth: item.id })}>
              <span className={styles.cloth} style={clothSwatch(clothOf(item.id))}>
                <Art kind="playmat" id={item.id!} size={56} className={styles.clothPrint} />
              </span>
            </Tile>
          ))}
        </div>
      </Shelf>
    </>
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

/** A set's symbol from Scryfall, or its code when there is none. */
function SetMark({ set }: { set?: string }) {
  const [failed, setFailed] = useState(false);
  if (!set || failed) return <b className={styles.setCode}>{set ?? '—'}</b>;
  return <img className={styles.setSymbol} src={`https://svgs.scryfall.io/sets/${set.toLowerCase()}.svg`} alt="" decoding="async" loading="lazy" onError={() => setFailed(true)} />;
}

/** A painted land style's Forest, as the table draws it. */
function PaintedLand({ style }: { style: string }) {
  const styleOf = useMemo(() => () => `${PAINTED_STYLE}${style}`, [style]);
  return (
    <span className={styles.card}>
      <LandStyleContext.Provider value={styleOf}>
        <CardFace card={{ name: 'Forest', ownerId: 'you' }} size="normal" />
      </LandStyleContext.Provider>
    </span>
  );
}

function LandShelf({ look, catalog, choose }: ShelfProps) {
  const t = useT();
  return (
    <Shelf id="lands">
      <div className={styles.tiles} role="radiogroup" aria-label={t('settings.looks.lands')}>
        <PlainTile on={!look.lands} label={t('settings.looks.default')} onPick={() => choose({ lands: undefined })}>
          <SetMark />
        </PlainTile>
        {catalogOf('land', catalog).map((item) => (
          <Tile key={item.id} item={item} on={look.lands === item.id} onPick={() => choose({ lands: item.id })}>
            {item.set ? <SetMark set={item.set} /> : <PaintedLand style={item.id!} />}
          </Tile>
        ))}
      </div>
    </Shelf>
  );
}

/** One shelf a capsule set; each style is worn on its own card, and picking a worn one takes it off. */
function CardStyleShelf({ look, catalog, choose }: ShelfProps) {
  const t = useT();
  const locale = useI18n((state) => state.locale);
  const worn = look.cardStyles ?? {};
  const cardStyles = catalogOf('cardstyle', catalog);
  const sets = [...new Set(cardStyles.map((item) => item.series ?? ''))];
  const setName = (series: string) => catalogName(catalog.find((item) => item.kind === 'sleeve' && item.series === series), locale) || series;
  const wear = (card: string, id: string | null) => {
    const next = { ...worn };
    if (id) next[card] = id;
    else delete next[card];
    choose({ cardStyles: Object.keys(next).length > 0 ? next : undefined });
  };
  return (
    <>
      <p className={styles.note}>{t('settings.looks.cardStyles.note')}</p>
      {sets.map((series) => (
        <Shelf key={series} id={`style-${series}`} title={setName(series)}>
          <div className={styles.tiles} role="group" aria-labelledby={`looks-style-${series}`}>
            {cardStyles.filter((item) => item.series === series).map((item) => {
              const card = item.card ?? item.name ?? '';
              const on = worn[card] === item.id;
              const resolved = item.id ? resolveCardStyle(item.id, card) : undefined;
              const special = Boolean(resolved && (resolved.framed || resolved.finish !== 'matte'));
              return (
                <Tile key={item.id} item={item} on={on} onPick={() => wear(card, on ? null : item.id!)}>
                  <TiltCard className={styles.cardStyle} disabled={!special} maxDeg={10}>
                    <CardFace card={{ name: card }} size="small" treatmentOverride={resolved} />
                  </TiltCard>
                  {special && resolved && (
                    <span className={styles.cardStyleTag}>{TREATMENT_LABELS[resolved.treatment]} · {FINISH_LABELS[resolved.finish]}</span>
                  )}
                </Tile>
              );
            })}
          </div>
        </Shelf>
      ))}
    </>
  );
}
