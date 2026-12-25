import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { DeckCardLists } from '../../core/decks/types';
import { api, apiOn } from '../connection';
import { signedInServers, useSession } from '../stores/session';
import { useBuilderPrefs } from './builderPrefs';
import { toWire } from './deckModel';

/** The server decks are checked on: the one picked in the deck builder while signed in to it, else the first. */
export function useCheckServer(): string | null {
  const picked = useBuilderPrefs((state) => state.checkServer);
  return useSession((state) => (picked && signedInServers(state).some((server) => server.id === picked) ? picked : state.defaultServer));
}

/** The check server's validation for the format, a moment after the deck stops changing. */
export function useValidation(deck: DeckCardLists, format: string) {
  const server = useCheckServer();
  const [settled, setSettled] = useState(deck);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(deck), 600);
    return () => clearTimeout(timer);
  }, [deck]);
  const wire = useMemo(() => toWire(settled), [settled]);
  return useQuery({
    queryKey: ['deckValidate', server, format, wire],
    queryFn: () => (server ? apiOn(server) : api).deckValidate(format, wire),
    enabled: settled.cards.length > 0,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
}
