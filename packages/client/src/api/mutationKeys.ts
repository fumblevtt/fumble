const explorerKeys = <const Scope extends readonly string[]>(all: Scope) => ({
  all,
  create: [...all, 'create'] as const,
  rename: [...all, 'rename'] as const,
  move: [...all, 'move'] as const,
  remove: [...all, 'remove'] as const,
});

const roomKeys = (roomId: string) => {
  const all = ['room', roomId] as const;
  const scenes = explorerKeys([...all, 'scenes'] as const);
  const notes = explorerKeys([...all, 'notes'] as const);
  const tokens = explorerKeys([...all, 'tokens'] as const);
  const audio = explorerKeys([...all, 'audio'] as const);
  return {
    all,
    join: [...all, 'join'] as const,
    logout: [...all, 'logout'] as const,
    invite: [...all, 'invite'] as const,
    settings: [...all, 'settings'] as const,
    users: [...all, 'users'] as const,
    permissions: [...all, 'permissions'] as const,
    scenes: {
      ...scenes,
      copy: [...scenes.all, 'copy'] as const,
      activate: [...scenes.all, 'activate'] as const,
      navigate: [...scenes.all, 'navigate'] as const,
      summon: [...scenes.all, 'summon'] as const,
    },
    notes,
    characters: {
      ...explorerKeys([...all, 'characters'] as const),
      copy: [...all, 'characters', 'copy'] as const,
    },
    chat: {
      delete: [...all, 'chat', 'delete'] as const,
      edit: [...all, 'chat', 'edit'] as const,
      clear: [...all, 'chat', 'clear'] as const,
    },
    modules: {
      apply: [...all, 'modules', 'apply'] as const,
    },
    tokens: { ...tokens, save: [...tokens.all, 'save'] as const },
    audio: {
      ...audio,
      upload: [...audio.all, 'upload'] as const,
      update: [...audio.all, 'update'] as const,
      scene: [...audio.all, 'scene'] as const,
    },
  };
};

export const mutationKeys = {
  account: {
    logout: ['account', 'logout'] as const,
    rooms: {
      all: ['account', 'rooms'] as const,
      update: ['account', 'rooms', 'update'] as const,
      nextGame: ['account', 'rooms', 'nextGame'] as const,
      modules: {
        apply: ['account', 'rooms', 'modules', 'apply'] as const,
      },
    },
  },
  room: roomKeys,
};
