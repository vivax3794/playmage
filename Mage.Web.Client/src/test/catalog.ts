import type { CareerCatalogItem } from '../protocol/generated/views';
import { setCatalog } from '../app/ui/cosmeticsCatalog';
import catalog from '../app/ui/data/cosmetics.json';

/** The cosmetics catalog, as a signed-in client has it. */
export function loadTestCatalog(): CareerCatalogItem[] {
  const items = catalog as CareerCatalogItem[];
  setCatalog(items);
  return items;
}
