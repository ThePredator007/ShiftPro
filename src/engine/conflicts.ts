import type {
  ISODate,
  MinutesFromMidnight,
  OperatingHours,
  ResolvedUnavailabilityBlock,
  Shift,
  ShiftConflictItem,
  ShiftValidationResult,
  UnavailabilityRule,
} from '../types/schedule';
import { addDaysISO } from '../data/seed';
import {
  formatTime,
  getWeekDates,
  getWeekdayFromISO,
  intervalsOverlap,
  resolveOperatingHours,
} from './time';

export interface ShiftCandidate {
  employeeId: string;
  date: ISODate;
  startMinutes: MinutesFromMidnight;
  endMinutes: MinutesFromMidnight;
}

export interface ValidationContext {
  operatingHours: OperatingHours;
  unavailability: UnavailabilityRule[];
  shifts: Shift[];
}

export function resolveUnavailabilityForDate(
  employeeId: string,
  date: ISODate,
  rules: UnavailabilityRule[]
): ResolvedUnavailabilityBlock[] {
  const weekday = getWeekdayFromISO(date);
  const blocks: ResolvedUnavailabilityBlock[] = [];

  for (const rule of rules) {
    if (rule.employeeId !== employeeId) continue;

    if (rule.kind === 'recurring') {
      if (rule.weekday !== weekday) continue;
      blocks.push({
        ruleId: rule.id,
        kind: 'recurring',
        allDay: rule.allDay,
        startMinutes: rule.allDay ? 0 : (rule.startMinutes ?? 0),
        endMinutes: rule.allDay ? 1440 : (rule.endMinutes ?? 1440),
        reason: rule.reason,
      });
    } else {
      if (date < rule.startDate || date > rule.endDate) continue;
      blocks.push({
        ruleId: rule.id,
        kind: 'one_off',
        allDay: rule.allDay,
        startMinutes: rule.allDay ? 0 : (rule.startMinutes ?? 0),
        endMinutes: rule.allDay ? 1440 : (rule.endMinutes ?? 1440),
        reason: rule.reason,
      });
    }
  }

  return blocks.sort((a, b) => a.startMinutes - b.startMinutes);
}

export function validateShiftPlacement(
  candidate: ShiftCandidate,
  context: ValidationContext,
  ignoreShiftId?: string
): ShiftValidationResult {
  const conflicts: ShiftConflictItem[] = [];

  // 1. Check same-employee double-booking (non-overlapping split shifts are allowed)
  for (const existing of context.shifts) {
    if (existing.id === ignoreShiftId) continue;
    if (existing.employeeId !== candidate.employeeId) continue;
    if (existing.date !== candidate.date) continue;

    if (
      intervalsOverlap(
        candidate.startMinutes,
        candidate.endMinutes,
        existing.startMinutes,
        existing.endMinutes
      )
    ) {
      conflicts.push({
        type: 'double_booking',
        overridable: false,
        startMinutes: existing.startMinutes,
        endMinutes: existing.endMinutes,
        message: `Overlaps existing shift (${formatTime(existing.startMinutes)}–${formatTime(existing.endMinutes)})`,
      });
    }
  }

  // 2. Check two-tier unavailability (overridable by manager)
  const unavailBlocks = resolveUnavailabilityForDate(
    candidate.employeeId,
    candidate.date,
    context.unavailability
  );

  for (const block of unavailBlocks) {
    if (
      intervalsOverlap(
        candidate.startMinutes,
        candidate.endMinutes,
        block.startMinutes,
        block.endMinutes
      )
    ) {
      const rangeLabel = block.allDay
        ? 'All Day'
        : `${formatTime(block.startMinutes)}–${formatTime(block.endMinutes)}`;
      const reasonSuffix = block.reason ? ` (${block.reason})` : '';
      conflicts.push({
        type: 'unavailability',
        overridable: true,
        startMinutes: block.startMinutes,
        endMinutes: block.endMinutes,
        reason: block.reason,
        message: `Unavailable ${rangeLabel}${reasonSuffix}`,
      });
    }
  }

  // 3. Check store operating hours (overridable with warning)
  const { config: hours } = resolveOperatingHours(
    candidate.date,
    context.operatingHours
  );
  if (hours.isClosed) {
    conflicts.push({
      type: 'outside_operating_hours',
      overridable: true,
      message: 'Store is marked Closed on this day',
    });
  } else if (
    candidate.startMinutes < hours.openMinutes ||
    candidate.endMinutes > hours.closeMinutes
  ) {
    conflicts.push({
      type: 'outside_operating_hours',
      overridable: true,
      startMinutes: hours.openMinutes,
      endMinutes: hours.closeMinutes,
      message: `Outside store hours (${formatTime(hours.openMinutes)}–${formatTime(hours.closeMinutes)})`,
    });
  }

  const hardBlocked = conflicts.some((c) => !c.overridable);
  return {
    valid: conflicts.length === 0,
    hardBlocked,
    conflicts,
  };
}

export interface CopiedShiftConflictReport {
  shift: Omit<Shift, 'id'>;
  conflicts: ShiftConflictItem[];
}

export interface CopyPreviousWeekPlan {
  sourceCount: number;
  shiftsToCreate: Omit<Shift, 'id'>[];
  flaggedConflicts: CopiedShiftConflictReport[];
  skippedDoubleBooked: number;
}

export function planCopyPreviousWeek(
  targetMonday: ISODate,
  context: ValidationContext,
  mode: 'merge' | 'replace'
): CopyPreviousWeekPlan {
  const prevMonday = addDaysISO(targetMonday, -7);
  const prevDates = getWeekDates(prevMonday);
  const prevDateSet = new Set(prevDates);
  const targetDates = new Set(getWeekDates(targetMonday));

  const sourceShifts = context.shifts.filter((s) => prevDateSet.has(s.date));
  const existingTargetShifts =
    mode === 'replace'
      ? context.shifts.filter((s) => !targetDates.has(s.date))
      : [...context.shifts];

  const shiftsToCreate: Omit<Shift, 'id'>[] = [];
  const flaggedConflicts: CopiedShiftConflictReport[] = [];
  let skippedDoubleBooked = 0;

  // Track virtual shifts so we don't double-book against previously accepted copied shifts
  const virtualShifts: Shift[] = [...existingTargetShifts];

  for (const src of sourceShifts) {
    const newDate = addDaysISO(src.date, 7);
    const candidate: Omit<Shift, 'id'> = {
      employeeId: src.employeeId,
      date: newDate,
      startMinutes: src.startMinutes,
      endMinutes: src.endMinutes,
      notes: src.notes,
    };

    const validation = validateShiftPlacement(candidate, {
      operatingHours: context.operatingHours,
      unavailability: context.unavailability,
      shifts: virtualShifts,
    });

    if (validation.hardBlocked) {
      skippedDoubleBooked += 1;
      continue;
    }

    if (!validation.valid) {
      candidate.overrideConflict = {
        acknowledgedAt: new Date().toISOString(),
        reasons: validation.conflicts.map((c) => c.message),
      };
      flaggedConflicts.push({
        shift: candidate,
        conflicts: validation.conflicts,
      });
    }

    shiftsToCreate.push(candidate);
    virtualShifts.push({ ...candidate, id: `virtual-${shiftsToCreate.length}` });
  }

  return {
    sourceCount: sourceShifts.length,
    shiftsToCreate,
    flaggedConflicts,
    skippedDoubleBooked,
  };
}
