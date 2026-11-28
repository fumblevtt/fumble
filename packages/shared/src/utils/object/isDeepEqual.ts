export function isDeepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => isDeepEqual(value, b[index]));
  }
  const aEntries = Object.entries(a);
  const bEntries = new Map(Object.entries(b));
  return (
    aEntries.length === bEntries.size &&
    aEntries.every(([key, value]) => bEntries.has(key) && isDeepEqual(value, bEntries.get(key)))
  );
}
