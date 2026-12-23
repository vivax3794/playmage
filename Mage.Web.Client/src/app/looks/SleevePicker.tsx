import { Shuffle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n, useT, type MessageKey } from '../i18n';
import { CardFace } from '../ui/CardFace';
import { catalogItem, catalogName, useCatalog } from '../ui/cosmeticsCatalog';
import { BACK_DESIGNS, CLASSIC_SLEEVE, PLAIN_SLEEVES, RANDOM_SLEEVE, allSleeves, sleeveKind } from '../ui/sleeves';
import styles from './SleevePicker.module.css';

export interface SleevePickerProps {
  /** the chosen sleeve's id; undefined is the first tile (the player's default, or the opponents' contrasting dye) */
  value: string | undefined;
  onPick(id: string | undefined): void;
  /** the first tile: what an unset choice wears and its name */
  unset: { sleeve: string; label: string };
  label: string;
}

/** Every sleeve, grouped: the plain dyes, the painted backs and the set sleeves, plus random. */
export function SleevePicker({ value, onPick, unset, label }: SleevePickerProps) {
  const t = useT();
  const locale = useI18n((state) => state.locale);
  useCatalog();
  const all = allSleeves();
  const name = (id: string) => {
    const plain = (PLAIN_SLEEVES as readonly string[]).indexOf(id);
    if (plain >= 0) return t(`sleeve.plain.${plain}` as MessageKey);
    if (id === CLASSIC_SLEEVE) return t('sleeve.classic');
    if (sleeveKind(id) === 'design') return t(`sleeve.back.${id.slice('back-'.length)}` as MessageKey);
    const item = catalogItem('sleeve', id);
    return item ? catalogName(item, locale) : id;
  };
  const tile = (id: string) => (
    <Tile key={id} on={value === id} label={name(id)} onPick={() => onPick(id)}>
      <CardFace card={{ name: '' }} hidden sleeve={id} size="normal" />
    </Tile>
  );
  const painted = [...BACK_DESIGNS.map((design) => `back-${design}`), CLASSIC_SLEEVE];

  return (
    <div className={styles.picker} role="radiogroup" aria-label={label}>
      <Group title={t('sleeve.group.plain')}>
        <Tile on={value === undefined} label={unset.label} onPick={() => onPick(undefined)}>
          <CardFace card={{ name: '' }} hidden sleeve={unset.sleeve} size="normal" />
        </Tile>
        <Tile on={value === RANDOM_SLEEVE} label={t('sleeve.random')} onPick={() => onPick(RANDOM_SLEEVE)}>
          <span className={styles.random}><Shuffle size={22} /></span>
        </Tile>
        {PLAIN_SLEEVES.map(tile)}
      </Group>
      <Group title={t('sleeve.group.painted')}>{painted.map(tile)}</Group>
      <Group title={t('sleeve.group.sets')}>{all.filter((id) => sleeveKind(id) === 'catalog').map(tile)}</Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h4>{title}</h4>
      <div className={styles.tiles}>{children}</div>
    </section>
  );
}

function Tile({ on, label, onPick, children }: { on: boolean; label: string; onPick(): void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={styles.tile} onClick={onPick}>
      <span className={styles.card} aria-hidden="true">{children}</span>
      <span className={styles.name}>{label}</span>
    </button>
  );
}
