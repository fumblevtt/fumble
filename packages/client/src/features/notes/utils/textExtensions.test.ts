import { languages } from '@codemirror/language-data';
import { isUsableTextExtension, NOTE_TEXT_EXTENSIONS } from '@fumblevtt/shared';
import { expect, test } from 'bun:test';

test('note text extensions are the usable CodeMirror extensions plus txt', () => {
  const codeMirror = new Set([
    ...languages.flatMap((language) => language.extensions).filter(isUsableTextExtension),
    'txt',
  ]);
  expect(new Set(NOTE_TEXT_EXTENSIONS)).toEqual(codeMirror);
  expect(NOTE_TEXT_EXTENSIONS).toHaveLength(codeMirror.size);
});
