export function throttle<T extends (...args: any[]) => any>(
  func: T,
  wait: number,
): (...args: Parameters<T>) => void {
  let lastCall = 0;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let lastArgs: Parameters<T>;

  return function (...args: Parameters<T>) {
    const now = Date.now();
    lastArgs = args;

    const invoke = () => {
      lastCall = Date.now();
      timeout = null;
      func(...lastArgs);
    };

    if (lastCall === 0 || now - lastCall >= wait) {
      invoke();
    } else if (!timeout) {
      timeout = setTimeout(invoke, wait - (now - lastCall));
    }
  };
}
