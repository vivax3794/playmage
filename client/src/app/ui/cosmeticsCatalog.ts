import bundled from './data/cosmetics.json';
import capsules from './data/capsule-cosmetics.json';

/** The cosmetics catalog: every sleeve and playmat the client can draw, with names and how each looks. */

export type CatalogKind = 'sleeve' | 'playmat';

export interface CatalogItem {
  kind: CatalogKind;
  id: string;
  name: string;
  /** a sleeve's dye */
  color?: string;
  /** a playmat's print ink */
  dye?: string;
  /** a playmat's seven cloth shades, darkest first */
  shades?: string[];
}

const items = [...bundled, ...capsules] as CatalogItem[];
const byKey = new Map(items.map((item) => [`${item.kind}:${item.id}`, item]));

export function catalogItem(kind: string | undefined, id: string | undefined | null): CatalogItem | undefined {
  return id ? byKey.get(`${kind}:${id}`) : undefined;
}

/** A kind's items in catalog order. */
export function catalogOf(kind: CatalogKind): CatalogItem[] {
  return items.filter((item) => item.kind === kind);
}

export function catalogName(item: Pick<CatalogItem, 'name' | 'id'> | undefined): string {
  return item?.name ?? item?.id ?? '';
}
