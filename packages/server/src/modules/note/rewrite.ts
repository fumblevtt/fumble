import { formatNoteLink, resolveNoteLink, WebsocketEvents } from '@fumblevtt/shared';
import { noteAudience, socketServerRef } from '@server/socket-server';
import { NoteStore } from '@server/store/notes';
import { NoteService, type NoteTreeKey } from './service';

type Edit = { from: number; to: number; insert: string };

function applyEdits(key: NoteTreeKey, noteId: string, content: string, edits: Edit[]) {
  const live = NoteStore.edit({ roomId: key.roomId, noteId }, edits);
  if (live) {
    socketServerRef.current
      ?.to(noteAudience(key.roomId, noteId))
      .emit(WebsocketEvents.NOTE_UPDATES, { noteId, ...live });
    return;
  }
  const next = edits
    .toSorted((a, b) => b.from - a.from)
    .reduce((text, edit) => text.slice(0, edit.from) + edit.insert + text.slice(edit.to), content);
  NoteService.save({ roomId: key.roomId, noteId, content: next });
}

export function relocateWithLinks<T>(key: NoteTreeKey, relocate: () => T): T {
  const before = NoteService.files(key);
  const snapshot = before.flatMap((source) => {
    const content = NoteService.content(key, source.id);
    if (content === null) return [];
    const links = NoteService.resolvedLinks(key, source, content).filter(
      ({ link }) => link.syntax !== 'app',
    );
    return links.length ? [{ id: source.id, content, links }] : [];
  });

  const result = relocate();

  const after = NoteService.files(key);
  const byId = new Map(after.map((file) => [file.id, file]));
  for (const source of snapshot) {
    const sourcePath = byId.get(source.id)?.path;
    if (!sourcePath) continue;
    const edits = source.links.flatMap(({ link, targetId }) => {
      const target = byId.get(targetId);
      if (!target || resolveNoteLink(after, link, sourcePath)?.id === targetId) return [];
      const insert = formatNoteLink(after, link.syntax, target, sourcePath);
      return insert === link.target ? [] : [{ from: link.from, to: link.to, insert }];
    });
    if (edits.length) applyEdits(key, source.id, source.content, edits);
  }
  NoteService.reindexTree(key);
  return result;
}
