import { describe, expect, it } from 'bun:test';
import { formatDate, formatTime } from './dateTimeFormat';

const at = new Date(2026, 0, 5, 14, 7, 9).getTime();

describe('formatDate', () => {
  it('orders the date parts', () => {
    expect(formatDate(at, 'dd-mm-yyyy')).toBe('05-01-2026');
    expect(formatDate(at, 'yyyy-mm-dd')).toBe('2026-01-05');
    expect(formatDate(at, 'mm-dd-yyyy')).toBe('01-05-2026');
  });
});

describe('formatTime', () => {
  it('uses the hour cycle', () => {
    expect(formatTime(at, '24h')).toContain('14:07');
    expect(formatTime(at, '12h')).toContain('02:07');
  });

  it('leaves out the seconds, as everywhere in the chat', () => {
    expect(formatTime(at, '24h')).not.toContain('09');
  });
});
