import { languages } from '@codemirror/language-data';
import { NOTE_TEXT_EXTENSIONS } from '@fumblevtt/shared';
import { expect, test } from 'bun:test';

test('note text extensions match the CodeMirror language list', () => {
  const codeMirror = new Set(languages.flatMap((language) => language.extensions));
  expect(new Set(NOTE_TEXT_EXTENSIONS)).toEqual(codeMirror);
  expect(NOTE_TEXT_EXTENSIONS).toHaveLength(codeMirror.size);
});
