import { Art } from '../looks/Art';
import { MatPrint as CardPrint } from '../ui/MatPrint';
import type { MatArt } from './playmats';
import styles from './MatPrint.module.css';

/**
 * The art printed into the table (playmats.ts matArtOf): a painted playmat's own painting, or a card's art. With
 * painted art off, a painting gives way to its card.
 */
export function MatPrint({ art }: { art: MatArt }) {
  if (!art) return null;
  const print = art.card ? <CardPrint card={art.card} /> : null;
  if ('painting' in art) return <Art kind="playmat" id={art.painting} size={1024} className={styles.art} fallback={print} />;
  return print;
}
