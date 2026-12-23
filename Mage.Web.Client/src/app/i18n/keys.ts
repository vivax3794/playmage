import type core from './en/core';
import type settings from './en/settings';
import type events from './en/events';
import type about from './en/about';
import type ai from './en/ai';
import type match from './en/match';
import type social from './en/social';
import type guide from './en/guide';

/** Every message key, across the English catalogs (core in the entry, the others with their screens). */
export type MessageKey = keyof typeof core | keyof typeof settings | keyof typeof events | keyof typeof about | keyof typeof ai | keyof typeof match
  | keyof typeof social
  | keyof typeof guide;
