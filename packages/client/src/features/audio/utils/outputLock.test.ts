import { expect, test } from 'bun:test';
import { claimAudioOutput } from './outputLock';

type Request = {
  callback: () => Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
};

function fakeLocks() {
  let held: Request | null = null;
  const queue: Request[] = [];
  const grant = () => {
    const next = held ? undefined : queue.shift();
    if (!next) return;
    held = next;
    void next.callback().then(() => {
      if (held === next) held = null;
      next.resolve();
      grant();
    });
  };
  return {
    request: (_name: string, options: LockOptions, callback: () => Promise<void>) =>
      new Promise<void>((resolve, reject) => {
        const request = { callback, resolve, reject };
        if (options.steal) {
          held?.reject(new DOMException('Stolen', 'AbortError'));
          held = null;
          queue.unshift(request);
        } else {
          options.signal?.addEventListener('abort', () => {
            const index = queue.indexOf(request);
            if (index === -1) return;
            queue.splice(index, 1);
            reject(new DOMException('Aborted', 'AbortError'));
          });
          queue.push(request);
        }
        grant();
      }),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));

test('one window plays; another can take over, and gives it back when it closes', async () => {
  const locks = fakeLocks();
  const plays = { first: false, second: false, third: false };
  const first = claimAudioOutput(locks, 'audio', (here) => (plays.first = here));
  const second = claimAudioOutput(locks, 'audio', (here) => (plays.second = here));
  await settle();
  expect(plays).toEqual({ first: true, second: false, third: false });

  second.playHere();
  await settle();
  expect(plays).toEqual({ first: false, second: true, third: false });

  second.release();
  await settle();
  expect(plays.first).toBe(true);

  first.release();
  claimAudioOutput(locks, 'audio', (here) => (plays.third = here));
  await settle();
  expect(plays.third).toBe(true);
});
