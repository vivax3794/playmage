import { Image as ImageIcon, Plus, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { DeckCardLists } from '../../core/decks/types';
import { cleanTag, MAX_TAGS, tagCounts } from '../../core/decks/tags';
import { useT } from '../i18n';
import { useDecks, type RosterDeck } from '../stores/decks';
import { notify } from '../stores/toasts';
import { Button } from '../ui/Button';
import { CoverDialog } from './CoverDialog';
import styles from './DeckShelf.module.css';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The shelf's filter (#200): every tag in use as a chip, and drafts shown or hidden. */
export function ShelfFilterBar({ decks }: { decks: RosterDeck[] }) {
  const t = useT();
  const filter = useDecks((state) => state.shelfFilter);
  const setFilter = useDecks((state) => state.setShelfFilter);
  const tags = useMemo(() => tagCounts(decks), [decks]);
  const drafts = decks.some((deck) => deck.draft);
  // a tag nobody uses any more doesn't keep hiding every deck
  const current = filter.tag && tags.some((entry) => entry.tag.toLowerCase() === filter.tag!.toLowerCase()) ? filter.tag : null;
  if (tags.length === 0 && !drafts && !filter.hideDrafts) return null;
  return (
    <div className={styles.filterBar} role="group" aria-label={t('decks.filter.label')}>
      <button type="button" className={current === null ? styles.chipOn : styles.chip} aria-pressed={current === null} onClick={() => setFilter({ tag: null })}>
        {t('decks.filter.all')}
      </button>
      {tags.map(({ tag, count }) => {
        const on = current?.toLowerCase() === tag.toLowerCase();
        return (
          <button key={tag} type="button" className={on ? styles.chipOn : styles.chip} aria-pressed={on} onClick={() => setFilter({ tag: on ? null : tag })}>
            {tag}<small>{count}</small>
          </button>
        );
      })}
      {(drafts || filter.hideDrafts) && (
        <label className={styles.check}>
          <input type="checkbox" checked={filter.hideDrafts} onChange={(event) => setFilter({ hideDrafts: event.target.checked })} />
          {t('decks.filter.hideDrafts')}
        </label>
      )}
    </div>
  );
}

/** A saved deck's tags, draft mark and cover, in the deck panel. */
export function DeckOrganizer({ deck }: { deck: RosterDeck }) {
  const t = useT();
  const [coverDeck, setCoverDeck] = useState<DeckCardLists | null>(null);
  const store = useDecks.getState;

  async function run(work: () => Promise<unknown>, failed: string) {
    try {
      await work();
    } catch (error) {
      notify(failed, errorText(error), 'error');
    }
  }

  return (
    <div className={styles.organizer}>
      <TagEditor deck={deck} onChange={(tags) => void run(() => store().setTags(deck.id, tags), t('decks.tags.failed'))} />
      <label className={styles.check}>
        <input type="checkbox" checked={deck.draft} onChange={(event) => void run(() => store().setDraft(deck.id, event.target.checked), t('decks.tags.failed'))} />
        {t('decks.draft')}
      </label>
      <div className={styles.row}>
        <Button
          variant="print"
          size="sm"
          icon={<ImageIcon size={16} />}
          onClick={() => void run(async () => setCoverDeck(await store().loadList(deck.id)), t('decks.cover.failed'))}
        >
          {t('decks.cover.choose')}
        </Button>
      </div>
      <CoverDialog
        open={!!coverDeck}
        onOpenChange={(open) => !open && setCoverDeck(null)}
        deck={coverDeck}
        onChange={(next) => void run(
          () => store().updateSaved(deck.id, (current) => ({ ...current, coverCard: next.coverCard, coverPinned: next.coverPinned })),
          t('decks.cover.failed'),
        )}
      />
    </div>
  );
}

function TagEditor({ deck, onChange }: { deck: RosterDeck; onChange(tags: string[]): void }) {
  const t = useT();
  const [text, setText] = useState('');
  const full = deck.tags.length >= MAX_TAGS;

  function add(event: FormEvent) {
    event.preventDefault();
    const typed = text.split(',').map(cleanTag).filter(Boolean);
    if (typed.length === 0) return;
    onChange([...deck.tags, ...typed]);
    setText('');
  }

  return (
    <div>
      <h3 className={styles.label}>{t('decks.tags')}</h3>
      {deck.tags.length > 0 && (
        <ul className={styles.tags}>
          {deck.tags.map((tag) => (
            <li key={tag} className={styles.tag}>
              {tag}
              <button type="button" aria-label={t('decks.tags.remove', { tag })} onClick={() => onChange(deck.tags.filter((other) => other !== tag))}>
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className={styles.tagForm} onSubmit={add}>
        <input
          className={styles.tagInput}
          value={text}
          disabled={full}
          maxLength={60}
          placeholder={full ? t('decks.tags.full', { count: MAX_TAGS }) : t('decks.tags.placeholder')}
          aria-label={t('decks.tags.add')}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className={styles.tagAdd} disabled={full || !cleanTag(text)} aria-label={t('decks.tags.add')}>
          <Plus size={15} aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

