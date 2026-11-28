import {
  collab,
  getSyncedVersion,
  receiveUpdates,
  sendableUpdates,
  type Update,
} from '@codemirror/collab';
import { ChangeSet, type Extension, Transaction } from '@codemirror/state';
import { type EditorView, ViewPlugin } from '@codemirror/view';
import {
  type EmitEventMap,
  type ListenEventMap,
  type NoteSession,
  type NoteUpdate,
  WebsocketEvents,
} from '@fumblevtt/shared';
import type { Socket } from 'socket.io-client';

export interface NoteSyncOptions {
  socket: Socket<EmitEventMap, ListenEventMap>;
  noteId: string;
  session: NoteSession;
  onPendingChange: (pending: boolean) => void;
  onResync: (session: NoteSession, lostChanges: boolean) => void;
}

const toUpdates = (updates: NoteUpdate[]): Update[] =>
  updates.map(({ clientID, changes }) => ({ clientID, changes: ChangeSet.fromJSON(changes) }));

export function noteSync({
  socket,
  noteId,
  session,
  onPendingChange,
  onResync,
}: NoteSyncOptions): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      private pushing = false;
      private pending = false;

      constructor(private readonly view: EditorView) {
        socket.on(WebsocketEvents.NOTE_UPDATES, this.onUpdates);
        socket.on('connect', this.onReconnect);
        window.addEventListener('beforeunload', this.onBeforeUnload);
      }

      update() {
        this.push();
      }

      destroy() {
        socket.off(WebsocketEvents.NOTE_UPDATES, this.onUpdates);
        socket.off('connect', this.onReconnect);
        window.removeEventListener('beforeunload', this.onBeforeUnload);
      }

      private receive(updates: NoteUpdate[]) {
        if (updates.length > 0) {
          this.view.dispatch(receiveUpdates(this.view.state, toUpdates(updates)), {
            annotations: Transaction.remote.of(true),
          });
        }
        this.push();
      }

      private onUpdates = (data: { noteId: string; version: number; updates: NoteUpdate[] }) => {
        if (data.noteId !== noteId) return;
        const synced = getSyncedVersion(this.view.state);
        if (data.version > synced) return this.pull();
        this.receive(data.updates.slice(synced - data.version));
      };

      private pull() {
        const version = getSyncedVersion(this.view.state);
        socket.emit(WebsocketEvents.NOTE_PULL, { noteId, version }, (updates) => {
          if (updates) this.receive(updates);
          else this.onReconnect();
        });
      }

      private push() {
        const updates = sendableUpdates(this.view.state);
        this.reportPending(updates.length > 0);
        if (this.pushing || updates.length === 0 || !socket.connected) return;

        this.pushing = true;
        const version = getSyncedVersion(this.view.state);
        const data = updates.map((update) => ({
          clientID: update.clientID,
          changes: update.changes.toJSON(),
        }));
        // Accepted updates come back as note:updates first, which confirms them.
        socket.emit(WebsocketEvents.NOTE_PUSH, { noteId, version, updates: data }, (accepted) => {
          this.pushing = false;
          if (accepted) this.push();
          else this.pull();
        });
      }

      // A new connection is not in the note yet; the server still has its changes unless it lost them.
      private onReconnect = () => {
        this.pushing = false;
        socket.emit(WebsocketEvents.NOTE_OPEN, noteId, (next) => {
          if (!next) return;
          if (next.epoch === session.epoch) this.pull();
          else onResync(next, this.pending);
        });
      };

      private onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (this.pending) event.preventDefault();
      };

      private reportPending(pending: boolean) {
        if (pending === this.pending) return;
        this.pending = pending;
        onPendingChange(pending);
      }
    },
  );

  return [collab({ startVersion: session.version, clientID: crypto.randomUUID() }), plugin];
}
