import type { CardStyleLayers, CareerCatalogItem } from '../../protocol/generated/views';

/**
 * Playmat's capsule machines (`machines/*.json`, copied from its server as they were): sets of card styles and, in the
 * mixed machine, playmats, avatars, frames and command frames. Each set also has a sleeve. These turn them into
 * catalog items the way Playmat's server did.
 */

interface MachineItem {
  id: string;
  kind?: string;
  name?: string;
  es?: string;
  card?: string;
  rarity?: string;
  color?: string;
  dye?: string;
  shades?: string[];
  light?: string;
  dark?: string;
  ring?: string;
  accent?: string;
  style?: string;
  treatment?: string;
  frameVariant?: string;
  finish?: string;
  layers?: CardStyleLayers;
}

interface MachineSet {
  id: string;
  name?: string;
  es?: string;
  capsule?: string;
  items: MachineItem[];
}

export interface Machine {
  id: string;
  kind: string;
  sets: MachineSet[];
}

export function capsuleItems(machines: readonly Machine[]): CareerCatalogItem[] {
  const items: CareerCatalogItem[] = [];
  for (const machine of machines) {
    for (const set of machine.sets) {
      for (const item of set.items) {
        const kind = item.kind || machine.kind;
        const name = item.name ?? item.card;
        items.push({
          kind,
          id: item.id,
          name,
          es: item.es ?? name,
          rarity: item.rarity ?? 'rare',
          color: item.color ?? set.capsule,
          dye: item.dye,
          shades: item.shades,
          light: item.light,
          dark: item.dark,
          ring: item.ring,
          accent: item.accent,
          style: item.style,
          series: set.id,
          ...(kind === 'cardstyle'
            ? { card: item.card, treatment: item.treatment, frameVariant: item.frameVariant, finish: item.finish, layers: item.layers }
            : {}),
        });
      }
      items.push({ kind: 'sleeve', id: `set-${set.id}`, name: set.name, es: set.es, rarity: 'mythic', color: set.capsule, series: set.id });
    }
  }
  return items;
}

const files = import.meta.glob<Machine>('./machines/*.json', { import: 'default', eager: true });

/** Every capsule machine's items. */
export const CAPSULE_ITEMS: readonly CareerCatalogItem[] = capsuleItems(Object.values(files));
