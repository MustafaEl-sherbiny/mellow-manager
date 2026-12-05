// All dates are stored as plain dates (UTC day) and displayed/derived in
// Africa/Cairo, as the brief requires. "Today" is always the Cairo date.

const CAIRO = 'Africa/Cairo';

export function cairoToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  const [y, m, dd] = d.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${dd} ${months[(m ?? 1) - 1]} ${y}`;
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function dayDiff(a: string, b: string): number {
  // a - b in whole days
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pa[0], pa[1] - 1, pa[2]) - Date.UTC(pb[0], pb[1] - 1, pb[2])) / 86400000);
}

// Week start comes from company settings; 6 = Saturday (brief default).
export function weekStartDate(today: string, weekStart: number): string {
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun
  const back = (dow - weekStart + 7) % 7;
  return addDays(today, -back);
}

// The week runs seven days, Saturday to Friday. Normal work is Saturday to
// Wednesday, but Thursday and Friday are ordinary days: overtime happens there,
// so tasks due on them belong in the week like any other day.
export function weekDays(today: string, weekStart: number): string[] {
  const start = weekStartDate(today, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: CAIRO, day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(dt);
}
