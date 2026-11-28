type OutputLocks = {
  request(name: string, options: LockOptions, callback: () => Promise<void>): Promise<void>;
};

export function claimAudioOutput(
  locks: OutputLocks,
  name: string,
  onChange: (playsHere: boolean) => void,
) {
  let claim = 0;
  let waiting: AbortController | null = null;
  let release: (() => void) | null = null;

  const request = (steal: boolean) => {
    const current = ++claim;
    waiting?.abort();
    waiting = steal ? null : new AbortController();
    locks
      .request(name, waiting ? { signal: waiting.signal } : { steal: true }, () => {
        waiting = null;
        onChange(true);
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      })
      .catch(() => {
        if (current !== claim) return;
        onChange(false);
        request(false);
      });
  };
  request(false);

  return {
    playHere: () => request(true),
    release: () => {
      claim += 1;
      waiting?.abort();
      release?.();
      release = null;
    },
  };
}
