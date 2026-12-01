import { describe, expect, test } from 'bun:test';
import { droppedImageName, embedText, pastedImageName } from './noteAttachments';

describe('attachment names', () => {
  test('names pasted images by their time, like Obsidian', () => {
    expect(pastedImageName(new Date(2026, 0, 2, 3, 4, 5))).toBe('Pasted image 20260102030405');
  });

  test('keeps a dropped file name without its extension or link-breaking characters', () => {
    expect(droppedImageName(new File([], 'Map of [the] city#2.png'))).toBe('Map of  the  city 2');
    expect(droppedImageName(new File([], '.png'))).toStartWith('Pasted image ');
  });

  test('writes embeds in either syntax', () => {
    expect(embedText('wiki', '/_assets/a b.png')).toBe('![[/_assets/a b.png]]');
    expect(embedText('markdown', '/_assets/a%20b.png')).toBe('![](/_assets/a%20b.png)');
  });
});
