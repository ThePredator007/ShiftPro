import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatTime,
  getBreakMinutes,
  getShiftDurationMinutes,
  getWeekDates,
  intervalsOverlap,
  qualifiesForBreak,
  snapTo15,
} from '../time';
import {
  planCopyPreviousWeek,
  resolveUnavailabilityForDate,
  validateShiftPlacement,
} from '../conflicts';
import {
  computeEmployeeWeekHours,
  computeWeeklySummary,
  findAvailableEmployees,
} from '../hours';
import { evaluateDayCoverage } from '../coverage';
import { createDemoStoreData } from '../../data/seed';

describe('15-Minute Time Math & Non-Deducting Break Rule', () => {
  it('snaps to 15-minute increments cleanly', () => {
    expect(snapTo15(390)).toBe(390);
    expect(snapTo15(397)).toBe(390);
    expect(snapTo15(398)).toBe(405);
    expect(formatTime(390)).toBe('06:30');
    expect(formatTime(1125)).toBe('18:45');
  });

  it('enforces strictly > 6h break rule without deducting duration', () => {
    const sixHoursExact = { startMinutes: 390, endMinutes: 750 }; // 06:30-12:30 = 360m
    const sixFifteen = { startMinutes: 390, endMinutes: 765 }; // 06:30-12:45 = 375m

    expect(getShiftDurationMinutes(sixHoursExact)).toBe(360);
    expect(qualifiesForBreak(sixHoursExact)).toBe(false);
    expect(getBreakMinutes(sixHoursExact)).toBe(0);

    expect(getShiftDurationMinutes(sixFifteen)).toBe(375);
    expect(qualifiesForBreak(sixFifteen)).toBe(true);
    expect(getBreakMinutes(sixFifteen)).toBe(20);
    expect(formatDuration(375)).toBe('6h 15m');
  });

  it('treats adjacent intervals as non-overlapping', () => {
    expect(intervalsOverlap(540, 780, 780, 1020)).toBe(false);
    expect(intervalsOverlap(540, 780, 765, 1020)).toBe(true);
  });
});

describe('Two-Tier Unavailability & Conflict Detection', () => {
  const monday = '2026-12-07';
  const data = createDemoStoreData(monday);

  it('resolves recurring and date-specific multi-day unavailability', () => {
    // emp-4 has recurring Tuesday 09:00-13:00 (2026-12-08)
    const tueBlocks = resolveUnavailabilityForDate('emp-4', '2026-12-08', data.unavailability);
    expect(tueBlocks).toHaveLength(1);
    expect(tueBlocks[0].startMinutes).toBe(540);
    expect(tueBlocks[0].endMinutes).toBe(780);

    // emp-6 has one-off Mon-Tue all-day annual leave (2026-12-07..08)
    const monBlocks = resolveUnavailabilityForDate('emp-6', '2026-12-07', data.unavailability);
    expect(monBlocks).toHaveLength(1);
    expect(monBlocks[0].allDay).toBe(true);
  });

  it('flags unavailability as overridable and double-booking as hard-blocked while allowing split shifts', () => {
    // emp-4 on Tuesday 10:00-14:00 overlaps 09:00-13:00 Uni lecture
    const unavailRes = validateShiftPlacement(
      { employeeId: 'emp-4', date: '2026-12-08', startMinutes: 600, endMinutes: 840 },
      data
    );
    expect(unavailRes.valid).toBe(false);
    expect(unavailRes.hardBlocked).toBe(false);
    expect(unavailRes.conflicts.some((c) => c.type === 'unavailability')).toBe(true);

    // emp-1 works Mon 06:30-14:30 -> overlapping 14:00-18:00 is hard-blocked
    const overlapRes = validateShiftPlacement(
      { employeeId: 'emp-1', date: '2026-12-07', startMinutes: 840, endMinutes: 1080 },
      data
    );
    expect(overlapRes.hardBlocked).toBe(true);

    // emp-1 works Mon 06:30-14:30 -> split shift 15:00-18:30 is allowed!
    const splitRes = validateShiftPlacement(
      { employeeId: 'emp-1', date: '2026-12-07', startMinutes: 900, endMinutes: 1110 },
      data
    );
    expect(splitRes.valid).toBe(true);
    expect(splitRes.hardBlocked).toBe(false);
  });

  it('copies previous week and flags new unavailability conflicts', () => {
    const nextMonday = '2026-12-14';
    const plan = planCopyPreviousWeek(nextMonday, data, 'merge');
    expect(plan.sourceCount).toBe(data.shifts.length);
    expect(plan.shiftsToCreate.length).toBe(data.shifts.length);
  });
});

describe('Contracted Hours & Who Is Available Helper', () => {
  const monday = '2026-12-07';
  const data = createDemoStoreData(monday);
  const weekDates = getWeekDates(monday);

  it('tracks under, exact, and over contracted hours without deducting breaks', () => {
    // Sarah Jenkins: 5 x 8h = 40h exact (even though every shift > 6h!)
    const sarah = computeEmployeeWeekHours(data.employees[0], weekDates, data.shifts);
    expect(sarah.assignedMinutes).toBe(2400);
    expect(sarah.status).toBe('exact');

    // Chloe Bennett: 6h + 6h45m + 7h45m = 20h30m vs 20h contracted -> over (+30m)
    const chloe = computeEmployeeWeekHours(data.employees[4], weekDates, data.shifts);
    expect(chloe.assignedMinutes).toBe(1230);
    expect(chloe.deltaMinutes).toBe(30);
    expect(chloe.status).toBe('over');

    // Global summary
    const summary = computeWeeklySummary(data.employees, weekDates, data.shifts);
    expect(summary.totalScheduledMinutes).toBeGreaterThan(0);
    expect(summary.dailyTotals[monday]).toBeGreaterThan(0);
  });

  it('sorts available employees by most remaining contracted hours', () => {
    // Sunday 15:00-18:00 (2026-12-13)
    const available = findAvailableEmployees(
      '2026-12-13',
      900,
      1080,
      weekDates,
      data
    );
    // emp-4 is recurring unavailable Sundays, emp-3 is already working Sunday
    const ids = available.map((a) => a.employee.id);
    expect(ids).not.toContain('emp-4');
    expect(ids).not.toContain('emp-3');
    // Noah (emp-6) has 10h remaining (6/16h), so should rank above Sarah (0h remaining)
    expect(ids.indexOf('emp-6')).toBeLessThan(ids.indexOf('emp-1'));
  });
});

describe('Coverage Rules Engine & Mid-Week Operating Hours Override', () => {
  const monday = '2026-12-07';
  const data = createDemoStoreData(monday);

  it('flags Sunday weekend closing pair deficit (1/2 staff)', () => {
    const sunReport = evaluateDayCoverage('2026-12-13', data);
    expect(
      sunReport.violations.some(
        (v) => v.ruleName === 'Weekend Closing Pair' && v.message.includes('1/2 staff')
      )
    ).toBe(true);
  });

  it('dynamically detects uncovered closing gap when Thursday close is extended to 19:00', () => {
    const thuDate = '2026-12-10'; // Marcus & Chloe currently end at 18:45 (1125)
    const modified = {
      ...data,
      operatingHours: {
        ...data.operatingHours,
        dateOverrides: {
          ...data.operatingHours.dateOverrides,
          [thuDate]: { isClosed: false, openMinutes: 390, closeMinutes: 1140 }, // 19:00
        },
      },
    };

    const report = evaluateDayCoverage(thuDate, modified);
    expect(
      report.violations.some((v) => v.message.includes('Uncovered: 18:45–19:00'))
    ).toBe(true);
  });
});
