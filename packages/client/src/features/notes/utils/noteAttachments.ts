import { parseNoteLinks } from '@fumblevtt/shared';
import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { tokens } from '@fluentui/react-components';

export type EmbedSyntax = 'wiki' | 'markdown';

export interface AttachmentCallbacks {
  upload: (file: File, name: string) => Promise<string | null>;
  resolveEmbed: (syntax: EmbedSyntax, target: string) => string | null;
}

const FORBIDDEN_NAME_CHARACTERS = /[[\]|#^/\\]/g;

const pad = (value: number) => String(value).padStart(2, '0');

export function pastedImageName(date = new Date()): string {
  const stamp = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
  return `Pasted image ${stamp}`;
}

export function droppedImageName(file: File): string {
  const stem = file.name
    .replace(/\.[^.]*$/, '')
    .replace(FORBIDDEN_NAME_CHARACTERS, ' ')
    .trim();
  return stem && !stem.startsWith('.') ? stem : pastedImageName();
}

export const embedText = (syntax: EmbedSyntax, target: string) =>
  syntax === 'wiki' ? `![[${target}]]` : `![](${target})`;

const addPending = StateEffect.define<{ id: number; pos: number }>();
const removePending = StateEffect.define<number>();

const pendingUploads = StateField.define<ReadonlyMap<number, number>>({
  create: () => new Map(),
  update(value, transaction) {
    let next = transaction.docChanged
      ? new Map([...value].map(([id, pos]) => [id, transaction.changes.mapPos(pos, 1)]))
      : value;
    for (const effect of transaction.effects) {
      if (effect.is(addPending)) next = new Map(next).set(effect.value.id, effect.value.pos);
      if (effect.is(removePending)) {
        const removed = effect.value;
        next = new Map([...next].filter(([id]) => id !== removed));
      }
    }
    return next;
  },
});

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
  ) {
    super();
  }

  eq(other: ImageWidget) {
    return other.src === this.src && other.alt === this.alt;
  }

  toDOM() {
    const wrapper = document.createElement('div');
    wrapper.className = 'cm-embed-image';
    const image = document.createElement('img');
    image.src = this.src;
    image.alt = this.alt;
    wrapper.append(image);
    return wrapper;
  }
}

const imagesOf = (data: DataTransfer | null) =>
  [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'));

const theme = EditorView.theme({
  '.cm-embed-image': { padding: `${tokens.spacingVerticalXS} 0` },
  '.cm-embed-image img': {
    display: 'block',
    maxWidth: '100%',
    maxHeight: '480px',
    borderRadius: tokens.borderRadiusMedium,
  },
});

export function noteAttachments(callbacks: AttachmentCallbacks): Extension {
  const embedDecorations = (state: EditorState): DecorationSet => {
    const ranges: Range<Decoration>[] = [];
    for (const link of parseNoteLinks(state.doc.toString())) {
      if (link.kind !== 'embed' || link.syntax === 'app') continue;
      const src = callbacks.resolveEmbed(link.syntax, link.target);
      if (!src) continue;
      const widget = new ImageWidget(src, link.target);
      ranges.push(
        Decoration.widget({ widget, block: true, side: 1 }).range(state.doc.lineAt(link.from).to),
      );
    }
    return Decoration.set(ranges, true);
  };

  const embeds = StateField.define<DecorationSet>({
    create: embedDecorations,
    update: (value, transaction) =>
      transaction.docChanged ? embedDecorations(transaction.state) : value,
    provide: (field) => EditorView.decorations.from(field),
  });

  let nextId = 0;
  const insertUploads = (
    view: EditorView,
    files: File[],
    pos: number,
    name: (file: File) => string,
  ) => {
    for (const file of files) {
      const id = nextId++;
      view.dispatch({ effects: addPending.of({ id, pos }) });
      void callbacks.upload(file, name(file)).then((embed) => {
        if (!view.dom.isConnected) return;
        const at = view.state.field(pendingUploads).get(id);
        view.dispatch({
          effects: removePending.of(id),
          ...(embed !== null && at !== undefined && { changes: { from: at, insert: embed } }),
        });
      });
    }
  };

  return [
    pendingUploads,
    embeds,
    theme,
    EditorView.domEventHandlers({
      paste: (event, view) => {
        const files = imagesOf(event.clipboardData);
        if (!files.length) return false;
        event.preventDefault();
        insertUploads(view, files, view.state.selection.main.head, () => pastedImageName());
        return true;
      },
      drop: (event, view) => {
        const files = imagesOf(event.dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        const pos =
          view.posAtCoords({ x: event.clientX, y: event.clientY }) ??
          view.state.selection.main.head;
        insertUploads(view, files, pos, droppedImageName);
        return true;
      },
    }),
  ];
}
