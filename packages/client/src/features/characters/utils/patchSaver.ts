import { createMergePatch, isJsonObject, type JsonObject } from '@fumblevtt/shared';

export function createPatchSaver(
  send: (patch: JsonObject, data: JsonObject) => void,
  wait: number,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saved: JsonObject | null = null;
  let pending: JsonObject | null = null;

  const flush = () => {
    clearTimeout(timer);
    if (!pending || !saved) return false;
    const patch = createMergePatch(saved, pending);
    saved = pending;
    pending = null;
    if (!isJsonObject(patch)) return false;
    send(patch, saved);
    return true;
  };

  return {
    schedule(previous: JsonObject, next: JsonObject) {
      saved ??= previous;
      pending = next;
      clearTimeout(timer);
      timer = setTimeout(flush, wait);
    },
    flush,
  };
}
