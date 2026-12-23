import { create } from 'zustand';
import type { CareerCatalogItem } from '../../protocol/generated/views';
import bundled from './data/cosmetics.json';
import capsules from './data/capsule-cosmetics.json';

/** The cosmetics catalog: every sleeve and playmat the client can draw, with names and how each looks. */

export type CatalogKind = 'sleeve' | 'playmat';

interface CatalogState {
  items: CareerCatalogItem[];
  byKey: Map<string, CareerCatalogItem>;
}

const key = (kind: string | undefined, id: string | undefined) => `${kind}:${id}`;

function stateOf(items: CareerCatalogItem[]): CatalogState {
  return { items, byKey: new Map(items.map((item) => [key(item.kind, item.id), item])) };
}

export const useCosmetics = create<CatalogState>(() => stateOf([...bundled, ...capsules] as CareerCatalogItem[]));

const listeners = new Set<(items: CareerCatalogItem[]) => void>();

/** Called with the catalog now and whenever it's replaced (plain modules that keep lookups, like sleeves.ts). */
export function onCatalog(listener: (items: CareerCatalogItem[]) => void): void {
  listeners.add(listener);
  listener(useCosmetics.getState().items);
}

/** Replaces the catalog (tests). */
export function setCatalog(items: CareerCatalogItem[]): void {
  useCosmetics.setState(stateOf(items));
  listeners.forEach((listener) => listener(items));
}

export function catalogItem(kind: string | undefined, id: string | undefined | null): CareerCatalogItem | undefined {
  return id ? useCosmetics.getState().byKey.get(key(kind, id)) : undefined;
}

/** A kind's items in catalog order. */
export function catalogOf(kind: CatalogKind, items: readonly CareerCatalogItem[] = useCosmetics.getState().items): CareerCatalogItem[] {
  return items.filter((item) => item.kind === kind);
}

/** An item's name in the reader's language ("es" or English). */
export function catalogName(item: Pick<CareerCatalogItem, 'name' | 'es' | 'id'> | undefined, locale: string): string {
  if (!item) return '';
  return (locale.startsWith('es') ? item.es : undefined) ?? item.name ?? item.id ?? '';
}

/** One item, re-rendering when the catalog arrives (components that draw a look). */
export function useCatalogItem(kind: CatalogKind, id: string | undefined | null): CareerCatalogItem | undefined {
  return useCosmetics((state) => (id ? state.byKey.get(key(kind, id)) : undefined));
}

/** The whole catalog, for screens that list it (the locker). */
export function useCatalog(): CareerCatalogItem[] {
  return useCosmetics((state) => state.items);
}
