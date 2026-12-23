const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** the paste shortcut as this player's keyboard writes it */
export const PASTE_KEYS = IS_MAC ? '⌘V' : 'Ctrl+V';
