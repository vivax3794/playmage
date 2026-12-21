import { useEffect } from 'react';
import { matchesKeyBind, matchesMouseBind, type PointerOrKeyBind } from '../../core/input/keybinds';
import { useKeybinds } from '../stores/keybinds';
import { isEditableEventTarget } from '../ui/keys';
import { useMatchUi } from './matchUi';

const MODIFIER_KEYS = { Control: 'ctrl', Alt: 'alt', Shift: 'shift', Meta: 'meta' } as const;

/**
 * Whether Peek at card is held after a key goes down or up. A modifier chord (default Alt) is held while exactly its
 * modifiers are; a key while it is down.
 */
export function peekAfterKey(bind: PointerOrKeyBind | null, event: Pick<KeyboardEvent, 'type' | 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>, held: boolean): boolean {
  if (!bind) return false;
  if (bind.kind === 'modifiers') {
    // keyup of a modifier still reports it held: count it released
    const released = event.type === 'keyup' ? MODIFIER_KEYS[event.key as keyof typeof MODIFIER_KEYS] : undefined;
    const down = (name: 'ctrl' | 'alt' | 'shift' | 'meta', flag: boolean) => flag && released !== name;
    return Boolean(bind.ctrl) === down('ctrl', event.ctrlKey) && Boolean(bind.alt) === down('alt', event.altKey)
      && Boolean(bind.shift) === down('shift', event.shiftKey) && Boolean(bind.meta) === down('meta', event.metaKey)
      && !!(bind.ctrl || bind.alt || bind.shift || bind.meta);
  }
  if (bind.kind === 'key') {
    if (event.type === 'keydown') return held || matchesKeyBind(bind, event);
    return held && !(event.code ? event.code === bind.code : event.key.toLowerCase() === bind.key.toLowerCase());
  }
  return held;
}

/** Tracks Peek at card (Controls) while a match is on screen (see MatchUiState.peekHeld). */
export function usePeekKey() {
  const bind = useKeybinds((state) => state.binds.peekCard.primary);
  useEffect(() => {
    const set = (peekHeld: boolean) => {
      if (useMatchUi.getState().peekHeld !== peekHeld) useMatchUi.setState({ peekHeld });
    };
    const onKey = (event: KeyboardEvent) => {
      if (isEditableEventTarget(event.target)) return;
      const held = useMatchUi.getState().peekHeld;
      set(peekAfterKey(bind, event, held));
      // a lone Alt released would open the browser's menu bar
      if (held && event.type === 'keyup' && event.key === 'Alt' && bind?.kind === 'modifiers' && bind.alt) event.preventDefault();
    };
    const onMouse = (event: MouseEvent) => {
      if (bind?.kind !== 'mouse' || event.button !== bind.button) return;
      set(event.type === 'mousedown' && matchesMouseBind(bind, event));
    };
    const release = () => set(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('mousedown', onMouse);
    window.addEventListener('mouseup', onMouse);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('mousedown', onMouse);
      window.removeEventListener('mouseup', onMouse);
      window.removeEventListener('blur', release);
      release();
    };
  }, [bind]);
}
