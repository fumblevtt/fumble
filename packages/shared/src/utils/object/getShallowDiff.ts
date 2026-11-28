export function getShallowDiff<T extends object>(prev: T, next: T): Partial<T> {
  const diff: Partial<T> = {};

  for (const key in prev) {
    if (prev[key] !== next[key]) {
      diff[key] = next[key];
    }
  }

  for (const key in next) {
    if (!(key in prev)) {
      diff[key] = next[key];
    }
  }

  return diff;
}
