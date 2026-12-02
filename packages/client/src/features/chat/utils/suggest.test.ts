import { describe, expect, test } from 'bun:test';
import { accept, type Member, suggest } from './suggest';

const members: Member[] = [
  { id: 'gm', name: 'Game Master', detail: 'Gamemaster', online: false },
  { id: 'knight', name: 'Sir Lance-a-lot', detail: 'Player', online: true },
  { id: 'odd', name: 'Odd]Name', detail: 'Player', online: true },
];
const labels = (before: string) => suggest(before, members, (name) => name).map((s) => s.label);

describe('suggest', () => {
  test('offers commands, then whisper names in brackets, then mentions', () => {
    expect(labels('/')).toEqual(['/w', '/me', '/r', '/roll', '/help']);
    expect(labels('/m')).toEqual(['/me']);
    expect(labels('/ro')).toEqual(['/roll']);
    expect(labels('/help')).toEqual([]);
    expect(labels('/w ')).toEqual(['Sir Lance-a-lot', 'Game Master']);
    expect(labels('/w ga')).toEqual(['Game Master']);
    expect(labels('/w [')).toEqual(['Sir Lance-a-lot', 'Game Master']);
    expect(labels('/w [Sir Lance-a-lot] [ga')).toEqual(['Game Master']);
    expect(labels('/w [Sir Lance-a-lot] hi [')).toEqual([]);
    expect(labels('/w [Sir Lance-a-lot] ga')).toEqual([]);
    expect(labels('hey @lan')).toEqual(['Sir Lance-a-lot']);
    expect(labels('hey @[sir l')).toEqual(['Sir Lance-a-lot']);
    expect(labels('hey @sir l')).toEqual([]);
    expect(labels('mail@x')).toEqual([]);
  });

  test('replaces what was typed with the pick', () => {
    const [master] = suggest('/w ga', members, String);
    expect(master && accept('/w ga', 5, master)).toEqual({ text: '/w [Game Master] ', caret: 17 });
    const [knight] = suggest('/w [si', members, String);
    expect(knight && accept('/w [si', 6, knight)).toEqual({
      text: '/w [Sir Lance-a-lot] ',
      caret: 21,
    });
    const [mention] = suggest('hi @[si', members, String);
    expect(mention && accept('hi @[si there', 7, mention)).toEqual({
      text: 'hi @[Sir Lance-a-lot]  there',
      caret: 22,
    });
  });
});
