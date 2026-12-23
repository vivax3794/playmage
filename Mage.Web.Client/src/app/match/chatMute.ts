import { create } from 'zustand';

interface ChatMuteState {
  /** games whose opponents are muted: their chat stays hidden */
  muted: Record<string, boolean>;
  toggleMute(gameId: string): void;
}

/** The per-game "Mute opponent" switch in the game log. */
export const useChatMute = create<ChatMuteState>((set) => ({
  muted: {},
  toggleMute(gameId) {
    set((state) => ({ muted: { ...state.muted, [gameId]: !state.muted[gameId] } }));
  },
}));
