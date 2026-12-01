export const TRASH_FOLDER = '_trash';
export const TRASH_GRACE_MS = 120_000;

type TrashItem = { owner: string; purge: () => Promise<void> };

const items = new Map<string, TrashItem>();
const connections = new Map<string, number>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function schedulePurge(owner: string, delay: number) {
  if (timers.has(owner)) return;
  timers.set(
    owner,
    setTimeout(() => {
      timers.delete(owner);
      void Trash.purgeOwner(owner);
    }, delay),
  );
}

export abstract class Trash {
  static add(id: string, item: TrashItem) {
    items.set(id, item);
    if (!connections.get(item.owner)) schedulePurge(item.owner, TRASH_GRACE_MS);
  }

  static has(id: string) {
    return items.has(id);
  }

  static take(id: string) {
    const item = items.get(id);
    items.delete(id);
    return item;
  }

  static async purgeOwner(owner: string) {
    for (const [id, item] of items) {
      if (item.owner !== owner) continue;
      items.delete(id);
      try {
        await item.purge();
      } catch (error) {
        console.error(`Failed to purge trash ${id}`, error);
      }
    }
  }

  static connect(owner: string) {
    connections.set(owner, (connections.get(owner) ?? 0) + 1);
    clearTimeout(timers.get(owner));
    timers.delete(owner);
  }

  static disconnect(owner: string, delay = TRASH_GRACE_MS) {
    const count = (connections.get(owner) ?? 1) - 1;
    if (count > 0) return void connections.set(owner, count);
    connections.delete(owner);
    schedulePurge(owner, delay);
  }

  static clearForTesting() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    items.clear();
    connections.clear();
  }
}
