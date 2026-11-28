export function createAttemptLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const failures = new Map<string, { count: number; resetAt: number }>();

  const current = (key: string, now: number) => {
    const entry = failures.get(key);
    if (entry && entry.resetAt <= now) {
      failures.delete(key);
      return undefined;
    }
    return entry;
  };

  return {
    isBlocked(key: string): boolean {
      return (current(key, Date.now())?.count ?? 0) >= limit;
    },
    fail(key: string) {
      const now = Date.now();
      if (failures.size > 10_000) {
        for (const [other, entry] of failures) if (entry.resetAt <= now) failures.delete(other);
      }
      const entry = current(key, now);
      if (entry) entry.count += 1;
      else failures.set(key, { count: 1, resetAt: now + windowMs });
    },
    succeed(key: string) {
      failures.delete(key);
    },
    clear() {
      failures.clear();
    },
  };
}

export const signInLimiter = createAttemptLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
