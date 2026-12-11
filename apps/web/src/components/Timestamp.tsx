/** One way to show a time (0.91.0, GitHub #241). Fourteen call sites each picked their own
 *  `toLocaleString` / `toLocaleDateString` / `toLocaleTimeString`, so the same kind of moment read
 *  "12/11/2026, 3:04:17 PM" in one history list and "3:04:17 PM" in the next, seconds and all.
 *
 *  - `time`: "3:04 PM". A log within one sitting (Combat's history, the sheet's save note).
 *  - `date`: "Dec 11, 2026". A creation date.
 *  - `datetime`: "Dec 11, 2026, 3:04 PM".
 *  - `relative`: "just now", "5 minutes ago", "today at 3:04 PM", "yesterday at 3:04 PM", then
 *    `datetime`. A history list, where how long ago matters more than the clock.
 *
 *  Never seconds. The full moment, seconds included, is in the `title` (and `dateTime`) for anyone
 *  who needs it. */
export type TimestampMode = 'time' | 'date' | 'datetime' | 'relative';

const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
const DATE: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function formatTimestamp(value: string | number | Date, mode: TimestampMode, now: Date = new Date(), locale?: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  // ICU writes a narrow no-break space before AM/PM in newer releases; one plain space reads the
  // same and keeps the output stable across Node and browser versions.
  const time = d.toLocaleTimeString(locale, TIME).replace(/\u202f/g, ' ');
  if (mode === 'time') return time;
  const date = d.toLocaleDateString(locale, DATE);
  if (mode === 'date') return date;
  if (mode === 'relative') {
    const ago = now.getTime() - d.getTime();
    if (ago >= 0) {
      const minutes = Math.floor(ago / 60_000);
      if (minutes < 1) return 'just now';
      if (minutes < 60) return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-minutes, 'minute');
      const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
      if (days === 0) return `today at ${time}`;
      if (days === 1) return `yesterday at ${time}`;
    }
  }
  return `${date}, ${time}`;
}

export function Timestamp({ value, mode = 'datetime', className }: { value: string | number | Date; mode?: TimestampMode; className?: string }) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return (
    <time className={className} dateTime={d.toISOString()} title={d.toLocaleString()}>
      {formatTimestamp(d, mode)}
    </time>
  );
}
