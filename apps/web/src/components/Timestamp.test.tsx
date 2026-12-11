// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { formatTimestamp, Timestamp } from './Timestamp.js';

// GitHub #241 (0.91.0): one time format, never seconds, relative for recent entries.
afterEach(cleanup);

const NOW = new Date(2026, 11, 11, 15, 30, 0);
const at = (h: number, m: number, s = 0, day = 11) => new Date(2026, 11, day, h, m, s);

describe('formatTimestamp', () => {
  it('never shows seconds', () => {
    const t = at(15, 4, 17);
    for (const mode of ['time', 'datetime', 'relative'] as const) {
      expect(formatTimestamp(t, mode, NOW, 'en-US')).not.toMatch(/:17/);
    }
    expect(formatTimestamp(t, 'time', NOW, 'en-US')).toBe('3:04 PM');
    expect(formatTimestamp(t, 'date', NOW, 'en-US')).toBe('Dec 11, 2026');
    expect(formatTimestamp(t, 'datetime', NOW, 'en-US')).toBe('Dec 11, 2026, 3:04 PM');
  });

  it('is relative for recent moments, then a date', () => {
    expect(formatTimestamp(at(15, 29, 40), 'relative', NOW, 'en-US')).toBe('just now');
    expect(formatTimestamp(at(15, 25), 'relative', NOW, 'en-US')).toBe('5 minutes ago');
    expect(formatTimestamp(at(9, 5), 'relative', NOW, 'en-US')).toBe('today at 9:05 AM');
    expect(formatTimestamp(at(22, 0, 0, 10), 'relative', NOW, 'en-US')).toBe('yesterday at 10:00 PM');
    expect(formatTimestamp(at(22, 0, 0, 8), 'relative', NOW, 'en-US')).toBe('Dec 8, 2026, 10:00 PM');
  });

  it('a moment in the future falls back to the date and time', () => {
    expect(formatTimestamp(at(16, 0), 'relative', NOW, 'en-US')).toBe('Dec 11, 2026, 4:00 PM');
  });

  it('an unreadable value is empty, not "Invalid Date"', () => {
    expect(formatTimestamp('not a date', 'datetime', NOW)).toBe('');
  });
});

describe('Timestamp', () => {
  it('renders a <time> with a machine-readable dateTime', () => {
    const { container } = render(<Timestamp value="2026-12-11T15:04:17.000Z" mode="date" />);
    const el = container.querySelector('time');
    expect(el?.getAttribute('dateTime')).toBe('2026-12-11T15:04:17.000Z');
    expect(el?.getAttribute('title')).toBeTruthy();
  });
});
