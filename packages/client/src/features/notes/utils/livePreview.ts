import { syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { tokens } from '@fluentui/react-components';

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

export type PreviewRange =
  | { kind: 'hide'; from: number; to: number }
  | { kind: 'link'; from: number; to: number }
  | { kind: 'task'; from: number; to: number; checked: boolean };

const WIKILINK = /(!?)\[\[([^[\]\n|]+?)(\|[^[\]\n]+?)?\]\]/g;
const BULLET = /^[-*+]$/;
const CODE_NODES = new Set(['InlineCode', 'FencedCode', 'CodeBlock']);

function revealedLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number;
    const last = state.doc.lineAt(range.to).number;
    for (let line = first; line <= last; line++) lines.add(line);
  }
  return lines;
}

function inCode(state: EditorState, pos: number): boolean {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
    node;
    node = node.parent
  ) {
    if (CODE_NODES.has(node.name)) return true;
  }
  return false;
}

function childrenNamed(node: SyntaxNode, name: string): SyntaxNode[] {
  const found: SyntaxNode[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === name) found.push(child);
  }
  return found;
}

function syntaxRanges(state: EditorState, from: number, to: number): PreviewRange[] {
  const ranges: PreviewRange[] = [];
  const hide = (start: number, end: number) => {
    if (end > start) ranges.push({ kind: 'hide', from: start, to: end });
  };
  syntaxTree(state).iterate({
    from,
    to,
    enter: ({ name, node }) => {
      const parent = node.parent?.name ?? '';
      if (name === 'HeaderMark' && parent.startsWith('ATXHeading')) {
        const end = state.sliceDoc(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to;
        hide(node.from, end);
      } else if (name === 'EmphasisMark' || name === 'StrikethroughMark') {
        hide(node.from, node.to);
      } else if (name === 'CodeMark' && parent === 'InlineCode') {
        hide(node.from, node.to);
      } else if (name === 'Link') {
        const marks = childrenNamed(node, 'LinkMark');
        const [open, close] = marks;
        if (!open || !close || childrenNamed(node, 'URL').length === 0) return;
        hide(open.from, open.to);
        if (close.from > open.to) ranges.push({ kind: 'link', from: open.to, to: close.from });
        hide(close.from, node.to);
        return false;
      } else if (name === 'TaskMarker') {
        const listMark = node.parent?.parent?.getChild('ListMark');
        const bullet = listMark && BULLET.test(state.sliceDoc(listMark.from, listMark.to));
        const start = bullet ? listMark.from : node.from;
        ranges.push({
          kind: 'task',
          from: start,
          to: node.to,
          checked: /x/i.test(state.sliceDoc(node.from, node.to)),
        });
      }
      return undefined;
    },
  });
  return ranges;
}

function wikilinkRanges(state: EditorState, from: number, to: number): PreviewRange[] {
  const ranges: PreviewRange[] = [];
  for (let pos = from; pos <= to;) {
    const line = state.doc.lineAt(pos);
    for (const match of line.text.matchAll(WIKILINK)) {
      const [whole, embed, target = '', alias] = match;
      const start = line.from + match.index;
      if (embed || inCode(state, start)) continue;
      const textStart = start + 2 + (alias ? target.length + 1 : 0);
      const end = start + whole.length;
      ranges.push({ kind: 'hide', from: start, to: textStart });
      ranges.push({ kind: 'hide', from: end - 2, to: end });
    }
    pos = line.to + 1;
  }
  return ranges;
}

export function livePreviewRanges(state: EditorState, from: number, to: number): PreviewRange[] {
  const revealed = revealedLines(state);
  const visible = (range: PreviewRange) =>
    !revealed.has(state.doc.lineAt(range.from).number) &&
    !revealed.has(state.doc.lineAt(range.to).number);
  return [...syntaxRanges(state, from, to), ...wikilinkRanges(state, from, to)]
    .filter(visible)
    .toSorted((a, b) => a.from - b.from || a.to - b.to);
}

class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }

  eq(other: TaskWidget) {
    return other.checked === this.checked;
  }

  toDOM(view: EditorView) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.checked;
    box.className = 'cm-task-checkbox';
    box.addEventListener('mousedown', (event) => {
      event.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(box));
      const marker = /\[( |x|X)\]/.exec(line.text);
      if (!marker) return;
      const at = line.from + marker.index + 1;
      view.dispatch({
        changes: { from: at, to: at + 1, insert: this.checked ? ' ' : 'x' },
        userEvent: 'input',
      });
    });
    return box;
  }

  ignoreEvent() {
    return true;
  }
}

const hidden = Decoration.replace({});
const linkText = Decoration.mark({ class: 'cm-preview-link' });

function buildDecorations(view: EditorView): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    for (const range of livePreviewRanges(view.state, from, to)) {
      if (range.kind === 'hide') decorations.push(hidden.range(range.from, range.to));
      else if (range.kind === 'link') decorations.push(linkText.range(range.from, range.to));
      else {
        decorations.push(
          Decoration.replace({ widget: new TaskWidget(range.checked) }).range(range.from, range.to),
        );
      }
    }
  }
  return Decoration.set(decorations, true);
}

const previewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const previewTheme = EditorView.baseTheme({
  '.cm-preview-link': { color: tokens.colorBrandForegroundLink },
  '.cm-task-checkbox': { margin: '0 0.4em 0 0', verticalAlign: 'middle', cursor: 'pointer' },
});

export const livePreview = [previewPlugin, previewTheme];
