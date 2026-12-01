import { ChangeSet, Text } from '@codemirror/state';
import type { NoteSession, NoteUpdate } from '@fumblevtt/shared';
import { NoteService } from '@server/modules/note/service';

const PERSIST_DELAY = 1000;
/** Long enough for a client to reconnect and catch up from the updates kept. */
const EVICT_DELAY = 60_000;
const HISTORY_LIMIT = 1000;
const MAX_LENGTH = 2_000_000;

type OpenNote = {
  roomId: string;
  noteId: string;
  epoch: string;
  doc: Text;
  base: number;
  updates: NoteUpdate[];
  viewers: Set<string>;
  dirty: boolean;
  persistTimer?: ReturnType<typeof setTimeout>;
  evictTimer?: ReturnType<typeof setTimeout>;
};

const notes = new Map<string, OpenNote>();
const keyOf = (roomId: string, noteId: string) => `${roomId}:${noteId}`;
const versionOf = (note: OpenNote) => note.base + note.updates.length;

function persist(note: OpenNote) {
  clearTimeout(note.persistTimer);
  note.persistTimer = undefined;
  if (!note.dirty) return true;
  try {
    NoteService.save({ roomId: note.roomId, noteId: note.noteId, content: note.doc.toString() });
    note.dirty = false;
    return true;
  } catch (error) {
    console.error(`Failed to save note ${note.noteId}`, error);
    return false;
  }
}

function schedulePersist(note: OpenNote) {
  note.dirty = true;
  clearTimeout(note.persistTimer);
  note.persistTimer = setTimeout(() => persist(note), PERSIST_DELAY);
}

function append(note: OpenNote, update: NoteUpdate, changes: ChangeSet) {
  note.doc = changes.apply(note.doc);
  note.updates.push(update);
  const excess = note.updates.length - HISTORY_LIMIT;
  if (excess > 0) {
    note.updates.splice(0, excess);
    note.base += excess;
  }
  schedulePersist(note);
}

function parseChanges(json: unknown, length: number) {
  try {
    const changes = ChangeSet.fromJSON(json);
    return changes.length === length && changes.newLength <= MAX_LENGTH ? changes : null;
  } catch {
    return null;
  }
}

function scheduleEvict(note: OpenNote) {
  note.evictTimer = setTimeout(() => {
    if (note.viewers.size > 0) return;
    // Kept until saved, so its changes are not lost.
    if (!persist(note)) return scheduleEvict(note);
    notes.delete(keyOf(note.roomId, note.noteId));
  }, EVICT_DELAY);
}

function load(roomId: string, noteId: string): OpenNote {
  const key = keyOf(roomId, noteId);
  const loaded = notes.get(key);
  if (loaded) return loaded;
  const { content } = NoteService.getById({ roomId, noteId });
  const note: OpenNote = {
    roomId,
    noteId,
    epoch: crypto.randomUUID(),
    // Split as CodeMirror does, so editors' changes fit files with CRLF line ends.
    doc: Text.of(content.split(/\r\n?|\n/)),
    base: 0,
    updates: [],
    viewers: new Set(),
    dirty: false,
  };
  notes.set(key, note);
  return note;
}

export abstract class NoteStore {
  static open({ roomId, noteId }: { roomId: string; noteId: string }, viewer: string): NoteSession {
    const note = load(roomId, noteId);
    clearTimeout(note.evictTimer);
    note.evictTimer = undefined;
    note.viewers.add(viewer);
    return { epoch: note.epoch, version: versionOf(note), doc: note.doc.toString() };
  }

  static push(
    { roomId, noteId }: { roomId: string; noteId: string },
    version: number,
    updates: NoteUpdate[],
  ): NoteUpdate[] | null {
    const note = notes.get(keyOf(roomId, noteId));
    if (!note || version !== versionOf(note)) return null;

    let doc = note.doc;
    const parsed: [NoteUpdate, ChangeSet][] = [];
    for (const update of updates) {
      const changes = parseChanges(update.changes, doc.length);
      if (!changes) return null;
      doc = changes.apply(doc);
      parsed.push([{ clientID: update.clientID, changes: changes.toJSON() }, changes]);
    }
    for (const [update, changes] of parsed) append(note, update, changes);
    return parsed.map(([update]) => update);
  }

  static peek({ roomId, noteId }: { roomId: string; noteId: string }) {
    return notes.get(keyOf(roomId, noteId))?.doc.toString() ?? null;
  }

  static pull({ roomId, noteId }: { roomId: string; noteId: string }, version: number) {
    const note = notes.get(keyOf(roomId, noteId));
    if (!note || version < note.base || version > versionOf(note)) return null;
    return note.updates.slice(version - note.base);
  }

  static replace({ roomId, noteId }: { roomId: string; noteId: string }, content: string) {
    const note = notes.get(keyOf(roomId, noteId));
    if (!note) {
      NoteService.save({ roomId, noteId, content });
      return null;
    }
    const version = versionOf(note);
    const changes = ChangeSet.of(
      { from: 0, to: note.doc.length, insert: content },
      note.doc.length,
    );
    const update = { clientID: 'server', changes: changes.toJSON() };
    append(note, update, changes);
    persist(note);
    return { version, updates: [update] };
  }

  static edit(
    { roomId, noteId }: { roomId: string; noteId: string },
    edits: readonly { from: number; to: number; insert: string }[],
  ) {
    const note = notes.get(keyOf(roomId, noteId));
    if (!note) return null;
    const version = versionOf(note);
    const changes = ChangeSet.of(edits, note.doc.length);
    const update = { clientID: 'server', changes: changes.toJSON() };
    append(note, update, changes);
    return { version, updates: [update] };
  }

  static save({ roomId, noteId }: { roomId: string; noteId: string }) {
    const note = notes.get(keyOf(roomId, noteId));
    return note ? persist(note) : false;
  }

  static close({ roomId, noteId }: { roomId: string; noteId: string }, viewer: string) {
    const note = notes.get(keyOf(roomId, noteId));
    if (!note?.viewers.delete(viewer) || note.viewers.size > 0) return;
    persist(note);
    scheduleEvict(note);
  }

  static closeAll(roomId: string, viewer: string) {
    for (const note of notes.values()) {
      if (note.roomId === roomId && note.viewers.has(viewer)) this.close(note, viewer);
    }
  }

  /** Deleted notes are dropped unsaved, so they are not written again. */
  static forget(roomId: string, noteIds: readonly string[]) {
    for (const noteId of noteIds) {
      const note = notes.get(keyOf(roomId, noteId));
      if (!note) continue;
      clearTimeout(note.persistTimer);
      clearTimeout(note.evictTimer);
      notes.delete(keyOf(roomId, noteId));
    }
  }

  static clearForTesting() {
    for (const note of notes.values()) {
      clearTimeout(note.persistTimer);
      clearTimeout(note.evictTimer);
    }
    notes.clear();
  }
}
