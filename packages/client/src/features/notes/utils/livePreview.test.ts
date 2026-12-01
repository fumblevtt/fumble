import { ensureSyntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, test } from 'bun:test';
import { livePreviewRanges } from './livePreview';

function rangesOf(doc: string, cursor = doc.length) {
  const state = EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor),
    extensions: markdown({ base: markdownLanguage }),
  });
  ensureSyntaxTree(state, doc.length, 5000);
  return livePreviewRanges(state, 0, doc.length).map((range) => ({
    ...range,
    text: doc.slice(range.from, range.to),
  }));
}

const hiddenText = (doc: string, cursor?: number) =>
  rangesOf(doc, cursor)
    .filter((range) => range.kind === 'hide')
    .map((range) => range.text);

describe('livePreviewRanges', () => {
  test('hides heading, emphasis, strikethrough and code marks off the cursor line', () => {
    const doc = '# Title **bold** ~~gone~~ `code`\n';
    expect(hiddenText(doc)).toEqual(['# ', '**', '**', '~~', '~~', '`', '`']);
  });

  test('reveals markup on the line holding the cursor', () => {
    expect(hiddenText('# Title\nnext', 2)).toEqual([]);
  });

  test('shows only the text of inline links', () => {
    const doc = 'see [Docs](https://example.com) here\n';
    const ranges = rangesOf(doc);
    expect(ranges.map((range) => [range.kind, range.text])).toEqual([
      ['hide', '['],
      ['link', 'Docs'],
      ['hide', '](https://example.com)'],
    ]);
  });

  test('hides wikilink brackets and alias targets, but not embeds or code', () => {
    const doc = '[[Gods]] [[Lore/Gods|the gods]] ![[map.png]] `[[raw]]`\n';
    expect(
      hiddenText(doc).filter(
        (text) => text.includes('[') || text.includes(']') || text.includes('|'),
      ),
    ).toEqual(['[[', ']]', '[[Lore/Gods|', ']]']);
  });

  test('turns task markers into checkboxes with their state', () => {
    const doc = '- [ ] open\n- [x] done\n';
    const tasks = rangesOf(doc).filter((range) => range.kind === 'task');
    expect(tasks.map((range) => [range.text, range.kind === 'task' && range.checked])).toEqual([
      ['- [ ]', false],
      ['- [x]', true],
    ]);
  });
});
