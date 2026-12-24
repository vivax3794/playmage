import { useCallback, useMemo, useRef, useState } from 'react';
import {
  fixCard, issuesOf, leaveOut, readList, startDraft, type DeckReading, type ImportDraft,
} from '../../../core/deckImport/draft';
import { recognize, type Recognized } from '../../../core/deckImport/recognize';
import { browserFixStore, importKey, resolveCards, type CardLookup, type PrintingPolicy } from '../../../core/deckImport/resolve';
import { scryfallRenamedCard } from '../../../core/deckImport/scryfallNames';
import { configuredImageProxy, proxiedScryfallUrl } from '../../../core/images/imageProxy';
import type { CardView } from '../../../protocol/generated/views';
import { api } from '../../connection';
import type { ImportSeed } from '../../stores/importSheet';

export const cardLookup: CardLookup = {
  lookupCards: (cards) => api.lookupCards(cards),
  searchCards: (criteria) => api.searchCards(criteria),
  renamedCard: (name) => scryfallRenamedCard(name, async (url) => {
    const response = await fetch(proxiedScryfallUrl(url, configuredImageProxy()), { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Scryfall answered ${response.status}`);
    return response.json();
  }),
};

export type ImportStep =
  | { kind: 'input'; failure?: string }
  | { kind: 'loading' }
  | { kind: 'preview'; draft: ImportDraft };

const NO_CARDS = 'No cards found. Paste one card per line, like “4 Lightning Bolt”.';

/** The import sheet's steps: read the list, then a draft the player fixes and saves. */
export function useImportFlow() {
  const [text, setText] = useState('');
  const [step, setStep] = useState<ImportStep>({ kind: 'input' });
  const run = useRef(0);
  const fixes = useMemo(() => browserFixStore(), []);

  const recognized: Recognized = useMemo(() => recognize(text), [text]);

  const draftFrom = useCallback(async (reading: DeckReading, fallbackName?: string, printings: PrintingPolicy = 'list') => {
    const ticket = ++run.current;
    setStep({ kind: 'loading' });
    try {
      if (reading.list.main.length + reading.list.side.length + reading.list.commanders.length + reading.list.companion.length === 0) {
        if (ticket === run.current) setStep({ kind: 'input', failure: NO_CARDS });
        return;
      }
      const draft = await startDraft(reading, cardLookup, { fixes, printings, fallbackName });
      if (ticket === run.current) setStep({ kind: 'preview', draft });
    } catch {
      if (ticket === run.current) setStep({ kind: 'input', failure: 'Couldn’t reach the card database. Check the connection and try again.' });
    }
  }, [fixes]);

  /** Read what's in the field as a deck list. */
  const submit = useCallback(async (input: string = text) => {
    const found = recognize(input);
    if (found.kind === 'empty') {
      setStep({ kind: 'input', failure: input.trim() ? NO_CARDS : undefined });
      return;
    }
    await draftFrom(readList(found.text));
  }, [text, draftFrom]);

  /** Start from what the sheet was opened with. */
  const seed = useCallback((value: ImportSeed | null) => {
    run.current += 1;
    if (!value) {
      setText('');
      setStep({ kind: 'input' });
      return;
    }
    if (value.kind === 'text') {
      setText(value.text);
      void submit(value.text);
      return;
    }
    setText('');
    void draftFrom(readList(value.text), value.name.replace(/\.[^.]+$/, ''));
  }, [submit, draftFrom]);

  const cancel = useCallback(() => {
    run.current += 1;
    setStep({ kind: 'input' });
  }, []);

  const backToInput = useCallback(() => {
    run.current += 1;
    setStep({ kind: 'input' });
  }, []);

  const updateDraft = useCallback((update: (draft: ImportDraft) => ImportDraft) => {
    setStep((current) => (current.kind === 'preview' ? { kind: 'preview', draft: update(current.draft) } : current));
  }, []);

  const pick = useCallback((key: string, card: CardView, original: { cardName: string; setCode: string | null; cardNumber: string | null }) => {
    fixes.set(importKey(original), { cardName: card.name ?? original.cardName, setCode: card.expansionSetCode ?? '', cardNumber: card.cardNumber ?? '' });
    updateDraft((draft) => fixCard(draft, key, card));
  }, [fixes, updateDraft]);

  const skip = useCallback((key: string) => updateDraft((draft) => leaveOut(draft, key)), [updateDraft]);

  /** Switch between the list's printings and the player's preferred ones, keeping their edits. */
  const setPrintings = useCallback(async (printings: PrintingPolicy) => {
    if (step.kind !== 'preview' || step.draft.printings === printings) return;
    const current = step.draft;
    const ticket = ++run.current;
    updateDraft((draft) => ({ ...draft, printings }));
    try {
      const lines = [...current.list.commanders, ...current.list.main, ...current.list.side, ...current.list.companion];
      const cards = await resolveCards(lines, cardLookup, { fixes, printings });
      if (ticket === run.current) updateDraft((draft) => ({ ...draft, cards, printings }));
    } catch {
      if (ticket === run.current) updateDraft((draft) => ({ ...draft, printings: current.printings }));
    }
  }, [step, fixes, updateDraft]);

  return {
    text, setText, step, recognized,
    submit, seed, cancel, backToInput, updateDraft, pick, skip, setPrintings,
    issues: step.kind === 'preview' ? issuesOf(step.draft) : [],
  };
}
