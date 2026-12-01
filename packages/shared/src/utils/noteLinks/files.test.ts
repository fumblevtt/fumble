import { describe, expect, test } from 'bun:test';
import {
  isNoteDocument,
  isNoteImage,
  isNoteMarkdown,
  isNoteText,
  splitNoteFileName,
  textExtensionOf,
} from './files';

describe('note file types', () => {
  test('tells markdown, text and images apart', () => {
    expect(isNoteMarkdown('/a/Note.md')).toBe(true);
    expect(isNoteText('/a/Note.md')).toBe(false);
    expect(isNoteText('/scripts/main.lua')).toBe(true);
    expect(isNoteImage('/scripts/main.lua')).toBe(false);
    expect(isNoteImage('/_assets/map.png')).toBe(true);
    expect(isNoteDocument('/_assets/map.png')).toBe(false);
    expect(isNoteDocument('/a/Note.md')).toBe(true);
    expect(isNoteDocument('/a/main.lua')).toBe(true);
  });

  test('prefers the longest matching extension', () => {
    expect(textExtensionOf('/build/x.cmake.in')).toBe('cmake.in');
    expect(textExtensionOf('/build/x.in')).toBe('in');
    expect(textExtensionOf('/.lua')).toBeNull();
  });

  test('lets the typed extension decide between a note and a text file', () => {
    expect(splitNoteFileName('Gods')).toEqual({ stem: 'Gods', extension: 'md' });
    expect(splitNoteFileName('Gods.md')).toEqual({ stem: 'Gods', extension: 'md' });
    expect(splitNoteFileName('script.lua')).toEqual({ stem: 'script', extension: 'lua' });
    expect(splitNoteFileName('v2.final')).toEqual({ stem: 'v2.final', extension: 'md' });
    expect(splitNoteFileName('.lua')).toEqual({ stem: '.lua', extension: 'md' });
  });

  test('ignores numeric and single-letter extensions, matches any case and knows .txt', () => {
    expect(splitNoteFileName('Chapter 1.1')).toEqual({ stem: 'Chapter 1.1', extension: 'md' });
    expect(splitNoteFileName('Plan B.e')).toEqual({ stem: 'Plan B.e', extension: 'md' });
    expect(splitNoteFileName('x.PY')).toEqual({ stem: 'x', extension: 'py' });
    expect(splitNoteFileName('todo.txt')).toEqual({ stem: 'todo', extension: 'txt' });
  });
});
