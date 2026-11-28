import { create } from 'zustand';

/** Messages from others that arrived while the chat was hidden. */
export const useUnreadChat = create<{ count: number }>()(() => ({ count: 0 }));
