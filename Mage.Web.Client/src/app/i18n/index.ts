import { create } from 'zustand';
import core from './en/core';
import type { MessageKey } from './keys';
import { createTranslator, type Messages, type Vars } from './translate';

export type { MessageKey } from './keys';

export type Translate = (key: MessageKey, vars?: Vars) => string;

/** The UI's text: the entry's messages now, a lazy screen's when it loads (registerMessages). */
const english: Messages = { ...core };

const warned = new Set<string>();
function missing(key: string) {
  if (!import.meta.env.DEV || warned.has(key)) return;
  warned.add(key);
  console.warn(`i18n: no message for "${key}" (is its English catalog registered?)`);
}

interface I18nState {
  t: Translate;
}

export const useI18n = create<I18nState>(() => ({
  t: createTranslator({ locale: 'en', messages: {}, fallback: english, onMissing: missing }),
}));

/** The translate function, for components. */
export function useT(): Translate {
  return useI18n((state) => state.t);
}

/** Translate outside React (toasts, store messages). */
export const t: Translate = (key, vars) => useI18n.getState().t(key, vars);

/** A screen that loads later adds its English messages here, at module load, before it first renders. */
export function registerMessages(messages: Messages): void {
  Object.assign(english, messages);
}

// Intl formatters are costly to build (tens of microseconds, more on a first use): one per options, kept
const formatters = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();

function formatter<T extends Intl.NumberFormat | Intl.DateTimeFormat>(kind: 'number' | 'date', options: object | undefined, make: () => T): T {
  const key = `${kind}|${options ? JSON.stringify(options) : ''}`;
  let found = formatters.get(key) as T | undefined;
  if (!found) {
    found = make();
    formatters.set(key, found);
  }
  return found;
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return formatter('number', options, () => new Intl.NumberFormat('en', options)).format(value);
}

export function formatDate(value: Date | number, options?: Intl.DateTimeFormatOptions): string {
  return formatter('date', options, () => new Intl.DateTimeFormat('en', options)).format(value);
}
