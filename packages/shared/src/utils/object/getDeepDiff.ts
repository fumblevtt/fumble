export function getDeepDiff<T extends object>(prev: T, next: T): Partial<T> {
  const diff: Partial<T> = {};

  const allKeys = new Set([...Object.keys(prev), ...Object.keys(next)]) as Set<keyof T>;

  for (const key of allKeys) {
    const prevValue = prev[key];
    const nextValue = next[key];

    if (prevValue === nextValue) continue;

    if (prevValue == null || nextValue == null) {
      diff[key] = nextValue;
      continue;
    }

    if (
      typeof prevValue === 'object' &&
      typeof nextValue === 'object' &&
      !Array.isArray(prevValue) &&
      !Array.isArray(nextValue) &&
      prevValue.constructor === Object &&
      nextValue.constructor === Object
    ) {
      const nestedDiff = getDeepDiff(
        prevValue as Record<string, any>,
        nextValue as Record<string, any>,
      );

      if (Object.keys(nestedDiff).length > 0) {
        diff[key] = nestedDiff as T[keyof T];
      }
      continue;
    }

    diff[key] = nextValue;
  }

  return diff;
}
