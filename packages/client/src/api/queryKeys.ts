import type { Rgb, TokenAppearance } from '@fumblevtt/shared';

const roomKeys = (roomId: string) => {
  const all = ['room', roomId] as const;
  return {
    all,
    detail: [...all, 'detail'] as const,
    users: [...all, 'users'] as const,
    me: [...all, 'me'] as const,
    snapshot: [...all, 'snapshot'] as const,
    permissions: [...all, 'permissions'] as const,
    scenes: [...all, 'scenes'] as const,
    tokens: [...all, 'tokens'] as const,
    audio: [...all, 'audio'] as const,
    sceneAudio: (sceneId: string) => [...all, 'audio', 'scene', sceneId] as const,
    waveform: (trackId: string) => [...all, 'waveform', trackId] as const,
    notes: [...all, 'notes'] as const,
    noteBacklinks: (noteId: string) => [...all, 'notes', 'backlinks', noteId] as const,
    modules: [...all, 'modules'] as const,
    characters: [...all, 'characters'] as const,
    character: (characterId: string) => [...all, 'character', characterId] as const,
    chat: [...all, 'chat'] as const,
  };
};

export const queryKeys = {
  account: {
    me: ['account', 'me'] as const,
    authOptions: ['account', 'authOptions'] as const,
    setup: ['account', 'setup'] as const,
    rooms: ['account', 'rooms'] as const,
  },
  admin: {
    rooms: ['admin', 'rooms'] as const,
  },
  room: roomKeys,
  moduleRegistry: ['moduleRegistry'] as const,
  /** A loaded module's code and translations, by install, so an update loads anew. */
  sheetModule: (installId: string) => ['sheetModule', installId] as const,
  tokenImage: (token: TokenAppearance, ringRgb: Rgb) => ['tokenImage', token, ringRgb] as const,
};
