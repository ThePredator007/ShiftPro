import type {
  DailyHoursConfig,
  ISODate,
  MinutesFromMidnight,
  OperatingHours,
  Shift,
  Weekday,
} from '../types/schedule';
import { addDaysISO, formatLocalISODate } from '../data/seed';

export const BREAK_THRESHOLD_MINUTES = 360; // Strictly > 6h (e.g., 6h 15m = 375m)
export const BREAK_DURATION_MINUTES = 20; // Non-deducting operational reminder
export const MIN_SHIFT_DURATION_MINUTES = 30;

export function snapTo15(minutes: number): MinutesFromMidnight {
  const snapped = Math.round(minutes / 15) * 15;
  return Math.max(0, Math.min(1440, snapped));
}

export function formatTime(minutes: MinutesFromMidnight): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(minutes: number): string {
  const sign = minutes < 0 ? '-' : '';
  const abs = Math.abs(Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (m === 0) return `${sign}${h}h`;
  return `${sign}${h}h ${m}m`;
}

export function formatHoursCompact(minutes: number): string {
  const hours = minutes / 60;
  const rounded = Math.round(hours * 100) / 100;
  return `${rounded}h`;
}

export function getShiftDurationMinutes(
  shift: Pick<Shift, 'startMinutes' | 'endMinutes'>
): number {
  return Math.max(0, shift.endMinutes - shift.startMinutes);
}

/**
 * Rule: Any shift strictly longer than 6 hours (> 360 mins, e.g. 6h 15m+)
 * automatically qualifies for a 20-minute non-deducting break.
 */
export function qualifiesForBreak(
  shift: Pick<Shift, 'startMinutes' | 'endMinutes'>
): boolean {
  return getShiftDurationMinutes(shift) > BREAK_THRESHOLD_MINUTES;
}

export function getBreakMinutes(
  shift: Pick<Shift, 'startMinutes' | 'endMinutes'>
): number {
  return qualifiesForBreak(shift) ? BREAK_DURATION_MINUTES : 0;
}

/**
 * Half-open interval overlap check: [aStart, aEnd) intersects [bStart, bEnd).
 * Adjacent intervals (e.g. 09:00-13:00 and 13:00-17:00) do NOT overlap.
 */
export function intervalsOverlap(
  aStart: MinutesFromMidnight,
  aEnd: MinutesFromMidnight,
  bStart: MinutesFromMidnight,
  bEnd: MinutesFromMidnight
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function parseISODateLocal(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function getWeekdayFromISO(iso: ISODate): Weekday {
  const dt = parseISODateLocal(iso);
  const jsDay = dt.getDay(); // 0=Sun, 1=Mon...
  const map: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[jsDay];
}

export function getWeekDates(mondayISO: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(mondayISO, i));
}

export function isTodayISO(iso: ISODate): boolean {
  return iso === formatLocalISODate(new Date());
}

export function formatDayHeaderDate(iso: ISODate): string {
  const dt = parseISODateLocal(iso);
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatFullDate(iso: ISODate): string {
  const dt = parseISODateLocal(iso);
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatWeekRangeLabel(mondayISO: ISODate): string {
  const start = parseISODateLocal(mondayISO);
  const end = parseISODateLocal(addDaysISO(mondayISO, 6));
  const sameMonth = start.getMonth() === end.getMonth();
  const sameYear = start.getFullYear() === end.getFullYear();

  if (sameMonth && sameYear) {
    const monthYear = end.toLocaleDateString('en-GB', {
      month: 'short',
      year: 'numeric',
    });
    return `${start.getDate()} – ${end.getDate()} ${monthYear}`;
  }
  const startStr = start.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
  const endStr = end.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

export function resolveOperatingHours(
  date: ISODate,
  operatingHours: OperatingHours
): { config: DailyHoursConfig; isOverride: boolean } {
  const override = operatingHours.dateOverrides[date];
  if (override) {
    return { config: override, isOverride: true };
  }
  const weekday = getWeekdayFromISO(date);
  return { config: operatingHours.weeklyDefaults[weekday], isOverride: false };
}

export function generateTimeOptions(
  minMinutes = 0,
  maxMinutes = 1440,
  step = 15
): { value: MinutesFromMidnight; label: string }[] {
  const options: { value: MinutesFromMidnight; label: string }[] = [];
  for (let m = minMinutes; m <= maxMinutes; m += step) {
    options.push({ value: m, label: formatTime(m) });
  }
  return options;
}
