import i18n from '@client/lib/i18n';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  type CompletionContext,
  type CompletionResult,
  completionKeymap,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import {
  Compartment,
  EditorSelection,
  EditorState,
  type Extension,
  type RangeSet,
  RangeSetBuilder,
  StateField,
  Transaction,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  GutterMarker,
  gutterLineClass,
  drawSelection,
  dropCursor,
  highlightActiveLineGutter,
  lineNumbers,
  EditorView,
  type KeyBinding,
  keymap,
  MatchDecorator,
  placeholder,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';
import { tokens } from '@fluentui/react-components';
import { tags } from '@lezer/highlight';
import { livePreview } from './livePreview';

export interface EditorCallbacks {
  onChange: (content: string, remote: boolean) => void;
  getNoteNames: () => readonly string[];
  onOpenLink: (target: string) => void;
}

const TEXT = { fontSize: 15, lineHeight: 1.6 };
const HEADINGS = [
  { size: 1.6, lineHeight: 1.3 },
  { size: 1.4, lineHeight: 1.3 },
  { size: 1.2, lineHeight: TEXT.lineHeight },
  { size: 1.1, lineHeight: TEXT.lineHeight },
  { size: 1, lineHeight: TEXT.lineHeight },
  { size: 1, lineHeight: TEXT.lineHeight },
];
const CODE_SIZE = 0.88;
const GUTTER = { fontSize: 12, lineHeight: TEXT.fontSize * TEXT.lineHeight };

/** From the top of the line box; most fonts reach ~0.3em further above the baseline than below. */
const baseline = (fontSize: number, lineHeight: number) =>
  (fontSize * lineHeight) / 2 + 0.3 * fontSize;

function gutterOffset(fontSize: number, lineHeight: number, strutSize = TEXT.fontSize) {
  const lineBaseline = Math.max(
    baseline(strutSize, TEXT.lineHeight),
    baseline(fontSize, lineHeight),
  );
  const offset = lineBaseline - baseline(GUTTER.fontSize, GUTTER.lineHeight / GUTTER.fontSize);
  return { transform: `translateY(${offset.toFixed(2)}px)` };
}

const theme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: `${TEXT.fontSize}px`,
    color: tokens.colorNeutralForeground1,
    backgroundColor: 'transparent',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: tokens.fontFamilyBase,
    lineHeight: `${TEXT.lineHeight}`,
    overflowX: 'hidden',
  },
  '.cm-content': {
    boxSizing: 'border-box',
    width: '100%',
    padding: '24px 32px 40vh 20px',
    caretColor: tokens.colorNeutralForeground1,
    // Room below the last line, so it can be written in the middle of the pane.
  },
  '.cm-line': { padding: 0 },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: tokens.colorNeutralForeground4,
  },
  '.cm-lineNumbers .cm-gutterElement': {
    minWidth: '28px',
    paddingLeft: '16px',
    paddingRight: '0',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: `${GUTTER.fontSize}px`,
    lineHeight: `${GUTTER.lineHeight}px`,
    ...gutterOffset(TEXT.fontSize, TEXT.lineHeight),
  },
  ...Object.fromEntries(
    HEADINGS.map(({ size, lineHeight }, index) => [
      `.cm-lineNumbers .cm-gutterElement.cm-gutter-h${index + 1}`,
      gutterOffset(TEXT.fontSize * size, lineHeight),
    ]),
  ),
  '.cm-lineNumbers .cm-gutterElement.cm-gutter-code': gutterOffset(
    TEXT.fontSize * CODE_SIZE,
    TEXT.lineHeight,
    TEXT.fontSize * CODE_SIZE,
  ),
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
  },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: tokens.colorNeutralForeground1 },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: `color-mix(in srgb, ${tokens.colorBrandBackground} 28%, transparent)` },
  '.cm-selectionMatch': {
    backgroundColor: `color-mix(in srgb, ${tokens.colorBrandBackground} 12%, transparent)`,
  },
  '.cm-placeholder': { color: tokens.colorNeutralForeground4, fontStyle: 'italic' },
  '.cm-codeblock': {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: `${CODE_SIZE}em`,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingLeft: '12px !important',
    paddingRight: '12px !important',
  },
  '.cm-wikilink': { color: tokens.colorBrandForegroundLink },
  '.cm-mod-down .cm-wikilink': { cursor: 'pointer', textDecoration: 'underline' },
  '.cm-panels': {
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
  },
  '.cm-panels.cm-panels-top': { borderBottom: `1px solid ${tokens.colorNeutralStroke2}` },
  '.cm-searchMatch': {
    backgroundColor: `color-mix(in srgb, ${tokens.colorPaletteYellowBackground3} 45%, transparent)`,
  },
  '.cm-tooltip': {
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow8,
    overflow: 'hidden',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: tokens.fontFamilyBase },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
  },
});

const highlightStyle = HighlightStyle.define([
  ...[tags.heading1, tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6].map(
    (tag, index) => ({
      tag,
      fontSize: `${HEADINGS[index].size}em`,
      lineHeight: `${HEADINGS[index].lineHeight}`,
      fontWeight: '700',
    }),
  ),
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.link, color: tokens.colorBrandForegroundLink },
  { tag: tags.url, color: tokens.colorNeutralForeground3 },
  { tag: tags.quote, color: tokens.colorNeutralForeground2 },
  {
    tag: tags.monospace,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: '0.9em',
    color: tokens.colorPaletteBerryForeground1,
  },
  {
    tag: [tags.processingInstruction, tags.meta, tags.contentSeparator],
    color: tokens.colorNeutralForeground4,
  },
  { tag: tags.labelName, color: tokens.colorNeutralForeground3 },
  {
    tag: [tags.keyword, tags.operatorKeyword, tags.modifier],
    color: tokens.colorPalettePurpleForeground2,
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp],
    color: tokens.colorPaletteGreenForeground1,
  },
  {
    tag: [tags.number, tags.bool, tags.null, tags.atom],
    color: tokens.colorPaletteDarkOrangeForeground1,
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: tokens.colorNeutralForeground3,
    fontStyle: 'italic',
  },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    color: tokens.colorPaletteBlueForeground2,
  },
  { tag: [tags.typeName, tags.className, tags.tagName], color: tokens.colorPaletteTealForeground2 },
  { tag: [tags.propertyName, tags.attributeName], color: tokens.colorPaletteMarigoldForeground1 },
  { tag: tags.invalid, color: tokens.colorPaletteRedForeground1 },
]);

class LineClassMarker extends GutterMarker {
  constructor(override readonly elementClass: string) {
    super();
  }
  override eq(other: GutterMarker) {
    return other.elementClass === this.elementClass;
  }
}

const headingMarkers = HEADINGS.map((_, index) => new LineClassMarker(`cm-gutter-h${index + 1}`));
const codeMarker = new LineClassMarker('cm-gutter-code');

function buildGutterLineClasses(state: EditorState): RangeSet<GutterMarker> {
  const builder = new RangeSetBuilder<GutterMarker>();
  syntaxTree(state).iterate({
    enter: (node) => {
      const heading = /^(?:ATXHeading|SetextHeading)([1-6])$/.exec(node.name);
      if (heading) {
        builder.add(node.from, node.from, headingMarkers[Number(heading[1]) - 1]);
        return false;
      }
      if (node.name !== 'FencedCode') return;
      for (let pos = node.from; pos <= node.to;) {
        const line = state.doc.lineAt(pos);
        builder.add(line.from, line.from, codeMarker);
        pos = line.to + 1;
      }
      return false;
    },
  });
  return builder.finish();
}

const gutterLineClasses = StateField.define<RangeSet<GutterMarker>>({
  create: buildGutterLineClasses,
  update: (value, transaction) =>
    transaction.docChanged || syntaxTree(transaction.state) !== syntaxTree(transaction.startState)
      ? buildGutterLineClasses(transaction.state)
      : value,
  provide: (field) => gutterLineClass.from(field),
});

const codeBlockLines = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = this.build(update.view);
      }
    }
    build(view: EditorView) {
      const builder = new RangeSetBuilder<Decoration>();
      const line = Decoration.line({ class: 'cm-codeblock' });
      for (const { from, to } of view.visibleRanges) {
        syntaxTree(view.state).iterate({
          from,
          to,
          enter: (node) => {
            if (node.name !== 'FencedCode') return;
            for (let pos = node.from; pos <= node.to;) {
              const { from: lineFrom, to: lineTo } = view.state.doc.lineAt(pos);
              builder.add(lineFrom, lineFrom, line);
              pos = lineTo + 1;
            }
            return false;
          },
        });
      }
      return builder.finish();
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const WIKILINK = /!?\[\[([^[\]|\n]+?)(?:\|[^[\]\n]+?)?\]\]/g;

const wikilinkMarks = ViewPlugin.fromClass(
  class {
    decorator = new MatchDecorator({
      regexp: WIKILINK,
      decoration: Decoration.mark({ class: 'cm-wikilink' }),
    });
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.decorator.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = this.decorator.updateDeco(update, this.decorations);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const modifierClass = ViewPlugin.fromClass(
  class {
    constructor(readonly view: EditorView) {
      window.addEventListener('keydown', this.onKey);
      window.addEventListener('keyup', this.onKey);
      window.addEventListener('blur', this.onBlur);
    }
    onKey = (event: KeyboardEvent) =>
      this.view.dom.classList.toggle('cm-mod-down', event.ctrlKey || event.metaKey);
    onBlur = () => this.view.dom.classList.remove('cm-mod-down');
    destroy() {
      window.removeEventListener('keydown', this.onKey);
      window.removeEventListener('keyup', this.onKey);
      window.removeEventListener('blur', this.onBlur);
    }
  },
);

function toggleWrap(marker: string) {
  return (view: EditorView) => {
    const { state } = view;
    const size = marker.length;
    view.dispatch(
      state.changeByRange((range) => {
        const before = state.sliceDoc(range.from - size, range.from);
        const after = state.sliceDoc(range.to, range.to + size);
        if (before === marker && after === marker) {
          return {
            changes: [
              { from: range.from - size, to: range.from },
              { from: range.to, to: range.to + size },
            ],
            range: EditorSelection.range(range.from - size, range.to - size),
          };
        }
        return {
          changes: [
            { from: range.from, insert: marker },
            { from: range.to, insert: marker },
          ],
          range: EditorSelection.range(range.from + size, range.to + size),
        };
      }),
      { userEvent: 'input' },
    );
    return true;
  };
}

function insertLink(view: EditorView) {
  view.dispatch(
    view.state.changeByRange((range) => {
      const text = view.state.sliceDoc(range.from, range.to);
      const insert = `[${text}]()`;
      return {
        changes: { from: range.from, to: range.to, insert },
        range: EditorSelection.cursor(range.from + insert.length - 1),
      };
    }),
    { userEvent: 'input' },
  );
  return true;
}

const formattingKeymap: KeyBinding[] = [
  { key: 'Mod-b', run: toggleWrap('**') },
  { key: 'Mod-i', run: toggleWrap('*') },
  { key: 'Mod-Shift-x', run: toggleWrap('~~') },
  { key: 'Mod-Shift-h', run: toggleWrap('==') },
  { key: 'Mod-k', run: insertLink },
];

function noteLinkCompletion(getNoteNames: () => readonly string[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/\[\[[^[\]|\n]*/);
    if (!match) return null;
    const closed = context.state.sliceDoc(context.pos, context.pos + 2) === ']]';
    return {
      from: match.from + 2,
      options: getNoteNames().map((name) => ({
        label: name,
        type: 'text',
        apply: closed ? name : `${name}]]`,
      })),
      validFor: /^[^[\]|\n]*$/,
    };
  };
}

function translatedPhrases(): Extension {
  return EditorState.phrases.of({
    Find: i18n.t('notes.editor.phrases.find'),
    Replace: i18n.t('notes.editor.phrases.replace'),
    next: i18n.t('notes.editor.phrases.next'),
    previous: i18n.t('notes.editor.phrases.previous'),
    all: i18n.t('notes.editor.phrases.all'),
    'match case': i18n.t('notes.editor.phrases.matchCase'),
    regexp: i18n.t('notes.editor.phrases.regexp'),
    'by word': i18n.t('notes.editor.phrases.byWord'),
    replace: i18n.t('notes.editor.phrases.replaceNext'),
    'replace all': i18n.t('notes.editor.phrases.replaceAll'),
    close: i18n.t('common.close'),
    'current match': i18n.t('notes.editor.phrases.currentMatch'),
    'on line': i18n.t('notes.editor.phrases.onLine'),
    'replaced $ matches': i18n.t('notes.editor.phrases.replacedMatches'),
    'replaced match on line $': i18n.t('notes.editor.phrases.replacedMatchOnLine'),
    'Go to line': i18n.t('notes.editor.phrases.goToLine'),
    go: i18n.t('notes.editor.phrases.go'),
    Completions: i18n.t('notes.editor.phrases.completions'),
    'Control character': i18n.t('notes.editor.phrases.controlCharacter'),
  });
}

function wikilinkAt(view: EditorView, pos: number): string | undefined {
  const line = view.state.doc.lineAt(pos);
  for (const match of line.text.matchAll(WIKILINK)) {
    const from = line.from + match.index;
    if (pos >= from && pos <= from + match[0].length) return match[1].split('#')[0].trim();
  }
  return undefined;
}

const changeListener = (callbacks: Pick<EditorCallbacks, 'onChange'>) =>
  EditorView.updateListener.of((update) => {
    if (!update.docChanged) return;
    const remote = update.transactions.every(
      (transaction) => !transaction.docChanged || transaction.annotation(Transaction.remote),
    );
    callbacks.onChange(update.state.doc.toString(), remote);
  });

const baseKeymap = (...extra: KeyBinding[]) =>
  keymap.of([
    ...extra,
    ...closeBracketsKeymap,
    ...completionKeymap,
    ...searchKeymap,
    ...historyKeymap,
    indentWithTab,
    ...defaultKeymap,
  ]);

const textTheme = EditorView.theme({
  '.cm-scroller': { fontFamily: tokens.fontFamilyMonospace, fontSize: '0.9em' },
});

export const textLanguage = new Compartment();

export function createTextEditorExtensions(
  callbacks: Pick<EditorCallbacks, 'onChange'>,
): Extension[] {
  return [
    history(),
    lineNumbers(),
    highlightActiveLineGutter(),
    drawSelection(),
    dropCursor(),
    closeBrackets(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    textLanguage.of([]),
    syntaxHighlighting(highlightStyle),
    modifierClass,
    theme,
    textTheme,
    translatedPhrases(),
    baseKeymap(),
    changeListener(callbacks),
  ];
}

export function createEditorExtensions(callbacks: EditorCallbacks): Extension[] {
  return [
    history(),
    lineNumbers(),
    gutterLineClasses,
    highlightActiveLineGutter(),
    drawSelection(),
    dropCursor(),
    closeBrackets(),
    highlightSelectionMatches(),
    autocompletion({
      override: [noteLinkCompletion(callbacks.getNoteNames)],
      icons: false,
    }),
    EditorView.lineWrapping,
    markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: true }),
    syntaxHighlighting(highlightStyle),
    codeBlockLines,
    wikilinkMarks,
    livePreview,
    modifierClass,
    theme,
    translatedPhrases(),
    placeholder(i18n.t('notes.editor.placeholder')),
    baseKeymap(...formattingKeymap),
    EditorView.domEventHandlers({
      mousedown: (event, view) => {
        if (!(event.ctrlKey || event.metaKey)) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        const target = pos === null ? undefined : wikilinkAt(view, pos);
        if (!target) return false;
        event.preventDefault();
        callbacks.onOpenLink(target);
        return true;
      },
    }),
    changeListener(callbacks),
  ];
}
