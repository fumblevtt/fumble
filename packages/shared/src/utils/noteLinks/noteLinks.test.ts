import { describe, expect, test } from 'bun:test';
import { formatNoteLink, parseNoteLinks, resolveNoteLink } from '.';

const entry = (id: string, path: string) => ({ id, path, isFolder: false });
const entries = [
  entry('gods', '/Lore/Gods.md'),
  entry('rootGods', '/Gods.md'),
  entry('deepGods', '/Lore/Old/Gods.md'),
  entry('tavern', '/Places/The Tavern.md'),
  entry('map', '/Places/map.png'),
  { id: null, path: '/Lore', isFolder: true },
];

const targets = (content: string) =>
  parseNoteLinks(content).map(({ kind, syntax, target }) => [kind, syntax, target]);

describe('parseNoteLinks', () => {
  test('finds wiki links with aliases, headings and embeds', () => {
    expect(targets('See [[Gods|the gods]], [[Lore/Gods#Pantheon]] and ![[map.png]].')).toEqual([
      ['link', 'wiki', 'Gods'],
      ['link', 'wiki', 'Lore/Gods'],
      ['embed', 'wiki', 'map.png'],
    ]);
  });

  test('finds markdown links, embeds and app links but not web links', () => {
    expect(
      targets(
        '[t](The%20Tavern.md) ![m](<map.png>) [w](https://x.dev) [a](fumble://note/abc) fumble://note/def',
      ),
    ).toEqual([
      ['link', 'markdown', 'The%20Tavern.md'],
      ['embed', 'markdown', 'map.png'],
      ['link', 'app', 'fumble://note/abc'],
      ['link', 'app', 'fumble://note/def'],
    ]);
  });

  test('ignores links in inline and fenced code', () => {
    expect(targets('`[[A]]` [[B]]\n```\n[[C]]\n```\n~~~md\n[d](d.md)\n~~~\n[[E]]')).toEqual([
      ['link', 'wiki', 'B'],
      ['link', 'wiki', 'E'],
    ]);
  });

  test('ranges cover exactly the target', () => {
    const content = 'x [[ Gods |alias]] [t](a%20b.md)';
    expect(parseNoteLinks(content).map((link) => content.slice(link.from, link.to))).toEqual([
      'Gods',
      'a%20b.md',
    ]);
  });
});

describe('resolveNoteLink', () => {
  const resolve = (syntax: 'wiki' | 'markdown' | 'app', target: string, source = '/Notes.md') =>
    resolveNoteLink(entries, { syntax, target }, source)?.id;

  test('prefers an exact path, then the closest note of that name', () => {
    expect(resolve('wiki', 'Lore/Gods')).toBe('gods');
    expect(resolve('wiki', 'Gods')).toBe('rootGods');
    expect(resolve('wiki', 'gods', '/Lore/Old/Notes.md')).toBe('rootGods');
    expect(resolve('wiki', 'Old/Gods')).toBe('deepGods');
    expect(resolve('wiki', 'map.png')).toBe('map');
    expect(resolve('wiki', 'Missing')).toBeUndefined();
  });

  test('without an exact path, picks the closest, then the shortest path', () => {
    const named = entries.filter((candidate) => candidate.id !== 'rootGods');
    const pick = (source: string) =>
      resolveNoteLink(named, { syntax: 'wiki', target: 'Gods' }, source)?.id;
    expect(pick('/Lore/Old/Notes.md')).toBe('deepGods');
    expect(pick('/Places/Notes.md')).toBe('gods');
  });

  test('resolves markdown paths relative to the note or the root', () => {
    expect(resolve('markdown', 'The%20Tavern.md', '/Places/Index.md')).toBe('tavern');
    expect(resolve('markdown', '../Lore/Gods', '/Places/Index.md')).toBe('gods');
    expect(resolve('markdown', '/Gods.md', '/Places/Index.md')).toBe('rootGods');
    expect(resolve('markdown', '../../Gods.md')).toBeUndefined();
  });

  test('resolves app links by id', () => {
    expect(resolve('app', 'fumble://note/tavern')).toBe('tavern');
  });
});

describe('formatNoteLink', () => {
  const tavern = entries[3] ?? entry('', '');
  const gods = entries[0] ?? entry('', '');

  test('writes the plain name when unique, the path otherwise', () => {
    expect(formatNoteLink(entries, 'wiki', tavern, '/x.md')).toBe('The Tavern');
    expect(formatNoteLink(entries, 'wiki', gods, '/x.md')).toBe('Lore/Gods');
  });

  test('writes encoded relative markdown paths', () => {
    expect(formatNoteLink(entries, 'markdown', tavern, '/Lore/x.md')).toBe(
      '../Places/The%20Tavern.md',
    );
    expect(formatNoteLink(entries, 'markdown', gods, '/Lore/Old/x.md')).toBe('../Gods.md');
  });

  test('writes attachments by their full path from the root', () => {
    const image = entry('image', '/_assets/Pasted image 1.png');
    expect(formatNoteLink([...entries, image], 'wiki', image, '/Lore/x.md')).toBe(
      '/_assets/Pasted image 1.png',
    );
    expect(formatNoteLink([...entries, image], 'markdown', image, '/Lore/x.md')).toBe(
      '/_assets/Pasted%20image%201.png',
    );
  });
});
