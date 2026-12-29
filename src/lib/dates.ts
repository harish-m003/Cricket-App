const opts = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, o);
const day = opts({ weekday: 'short', day: 'numeric', month: 'short' });
const dayYear = opts({ day: 'numeric', month: 'short', year: 'numeric' });
const time = opts({ hour: 'numeric', minute: '2-digit' });

export const formatDay = (d: string | Date) => day.format(new Date(d));
export const formatTime = (d: string | Date) => time.format(new Date(d));
export const formatDate = (d: string | Date) => dayYear.format(typeof d === 'string' && d.length === 10 ? parseDay(d) : new Date(d));

export function formatWhen(d: string | Date): string {
  const at = new Date(d);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(at) - start(new Date())) / 86400000);
  const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : formatDay(at);
  return `${label}, ${formatTime(at)}`;
}

/** Calendar dates (no time zone) as yyyy-mm-dd. */
export const toDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function timeAgo(d: string): string {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return formatDate(d);
}
