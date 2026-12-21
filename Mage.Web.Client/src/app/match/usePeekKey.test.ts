import { describe, expect, it } from 'vitest';
import type { PointerOrKeyBind } from '../../core/input/keybinds';
import { peekAfterKey } from './usePeekKey';

const key = (type: 'keydown' | 'keyup', name: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}, code = '') =>
  ({ type, key: name, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe('peekAfterKey', () => {
  const alt: PointerOrKeyBind = { kind: 'modifiers', alt: true };

  it('holds a modifier chord while exactly its modifiers are down', () => {
    expect(peekAfterKey(alt, key('keydown', 'Alt', { altKey: true }), false)).toBe(true);
    expect(peekAfterKey(alt, key('keyup', 'Alt', { altKey: true }), true)).toBe(false);
    // Ctrl+Alt is another chord
    expect(peekAfterKey(alt, key('keydown', 'Control', { altKey: true, ctrlKey: true }), true)).toBe(false);
    expect(peekAfterKey(alt, key('keyup', 'Control', { altKey: true, ctrlKey: true }), false)).toBe(true);
  });

  it('holds a key while it is down', () => {
    const v: PointerOrKeyBind = { kind: 'key', code: 'KeyV', key: 'v' };
    expect(peekAfterKey(v, key('keydown', 'v', {}, 'KeyV'), false)).toBe(true);
    expect(peekAfterKey(v, key('keydown', 'x', {}, 'KeyX'), true)).toBe(true);
    expect(peekAfterKey(v, key('keyup', 'x', {}, 'KeyX'), true)).toBe(true);
    expect(peekAfterKey(v, key('keyup', 'v', {}, 'KeyV'), true)).toBe(false);
  });

  it('is never held without a binding', () => {
    expect(peekAfterKey(null, key('keydown', 'Alt', { altKey: true }), false)).toBe(false);
  });
});
