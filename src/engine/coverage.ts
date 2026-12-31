import type {
  CoverageRule,
  CoverageViolation,
  DayCoverageReport,
  Employee,
  ISODate,
  MinutesFromMidnight,
  OperatingHours,
  Role,
  Shift,
  SlotCoverageSnapshot,
} from '../types/schedule';
import {
  formatTime,
  getShiftDurationMinutes,
  getWeekdayFromISO,
  resolveOperatingHours,
} from './time';

export interface CoverageContext {
  employees: Employee[];
  roles: Role[];
  operatingHours: OperatingHours;
  coverageRules: CoverageRule[];
  shifts: Shift[];
}

function resolveRuleWindow(
  rule: CoverageRule,
  openMinutes: MinutesFromMidnight,
  closeMinutes: MinutesFromMidnight
): { start: MinutesFromMidnight; end: MinutesFromMidnight } | null {
  let start = openMinutes;
  let end = closeMinutes;

  switch (rule.scope.type) {
    case 'opening': {
      start = openMinutes;
      end = Math.min(closeMinutes, openMinutes + Math.max(15, rule.scope.windowMinutes));
      break;
    }
    case 'closing': {
      end = closeMinutes;
      start = Math.max(openMinutes, closeMinutes - Math.max(15, rule.scope.windowMinutes));
      break;
    }
    case 'full_day': {
      start = openMinutes;
      end = closeMinutes;
      break;
    }
    case 'custom': {
      start = Math.max(openMinutes, rule.scope.startMinutes);
      const rawEnd =
        rule.scope.endMinutes === 'close' ? closeMinutes : rule.scope.endMinutes;
      end = Math.min(closeMinutes, rawEnd);
      break;
    }
  }

  if (end <= start) return null;
  return { start, end };
}

interface ContiguousRange {
  start: MinutesFromMidnight;
  end: MinutesFromMidnight;
  minObserved: number;
}

function mergeSlotRanges(
  failingSlots: { start: MinutesFromMidnight; end: MinutesFromMidnight; observed: number }[]
): ContiguousRange[] {
  if (failingSlots.length === 0) return [];
  const merged: ContiguousRange[] = [];

  for (const slot of failingSlots) {
    const prev = merged[merged.length - 1];
    if (prev && prev.end === slot.start) {
      prev.end = slot.end;
      prev.minObserved = Math.min(prev.minObserved, slot.observed);
    } else {
      merged.push({
        start: slot.start,
        end: slot.end,
        minObserved: slot.observed,
      });
    }
  }
  return merged;
}

export function evaluateDayCoverage(
  date: ISODate,
  context: CoverageContext
): DayCoverageReport {
  const { config: hours, isOverride } = resolveOperatingHours(
    date,
    context.operatingHours
  );
  const dayShifts = context.shifts.filter((s) => s.date === date);
  const totalShiftMinutes = dayShifts.reduce(
    (sum, s) => sum + getShiftDurationMinutes(s),
    0
  );

  const violations: CoverageViolation[] = [];

  if (hours.isClosed) {
    if (dayShifts.length > 0) {
      violations.push({
        id: `closed-${date}`,
        ruleName: 'Store Closed',
        severity: 'warning',
        message: `${dayShifts.length} shift${dayShifts.length > 1 ? 's' : ''} scheduled on a Closed day`,
        startMinutes: 0,
        endMinutes: 1440,
      });
    }
    return {
      date,
      hours,
      isOverride,
      slots: [],
      violations,
      totalShiftMinutes,
    };
  }

  const employeeMap = new Map(context.employees.map((e) => [e.id, e]));
  const roleMap = new Map(context.roles.map((r) => [r.id, r]));

  // Build 15-minute slot grid across [openMinutes, closeMinutes)
  const slots: SlotCoverageSnapshot[] = [];
  for (let t = hours.openMinutes; t < hours.closeMinutes; t += 15) {
    const slotEnd = Math.min(t + 15, hours.closeMinutes);
    const activeEmployeeIds = new Set<string>();
    const roleCounts: Record<string, number> = {};

    for (const sh of dayShifts) {
      if (sh.startMinutes <= t && sh.endMinutes >= slotEnd) {
        if (!activeEmployeeIds.has(sh.employeeId)) {
          activeEmployeeIds.add(sh.employeeId);
          const emp = employeeMap.get(sh.employeeId);
          if (emp) {
            for (const rid of emp.roleIds) {
              roleCounts[rid] = (roleCounts[rid] ?? 0) + 1;
            }
          }
        }
      }
    }

    const headcount = activeEmployeeIds.size;
    slots.push({
      slotStart: t,
      slotEnd,
      headcount,
      roleCounts,
      hasViolation: false,
      isUncovered: headcount === 0,
    });
  }

  // 1. Flag uncovered operating hours (0 staff present)
  const uncoveredSlots = slots
    .filter((s) => s.isUncovered)
    .map((s) => ({ start: s.slotStart, end: s.slotEnd, observed: 0 }));

  for (const range of mergeSlotRanges(uncoveredSlots)) {
    violations.push({
      id: `uncovered-${date}-${range.start}`,
      ruleName: 'Uncovered Hours',
      severity: 'error',
      message: `Uncovered: ${formatTime(range.start)}–${formatTime(range.end)} (0 staff)`,
      startMinutes: range.start,
      endMinutes: range.end,
    });
  }

  // 2. Evaluate enabled coverage rules matching this weekday
  const weekday = getWeekdayFromISO(date);
  const activeRules = context.coverageRules.filter(
    (r) => r.enabled && r.days.includes(weekday)
  );

  for (const rule of activeRules) {
    const window = resolveRuleWindow(rule, hours.openMinutes, hours.closeMinutes);
    if (!window) continue;

    const headcountFails: { start: number; end: number; observed: number }[] = [];
    const roleFails: { start: number; end: number; observed: number }[] = [];
    const reqRoleMin = rule.requiredRoleId ? Math.max(1, rule.minRoleCount ?? 1) : 0;

    for (const slot of slots) {
      if (slot.slotStart < window.start || slot.slotEnd > window.end) continue;

      if (slot.headcount < rule.minHeadcount) {
        slot.hasViolation = true;
        headcountFails.push({
          start: slot.slotStart,
          end: slot.slotEnd,
          observed: slot.headcount,
        });
      }

      if (rule.requiredRoleId) {
        const count = slot.roleCounts[rule.requiredRoleId] ?? 0;
        if (count < reqRoleMin) {
          slot.hasViolation = true;
          roleFails.push({
            start: slot.slotStart,
            end: slot.slotEnd,
            observed: count,
          });
        }
      }
    }

    for (const range of mergeSlotRanges(headcountFails)) {
      violations.push({
        id: `hc-${rule.id}-${range.start}`,
        ruleId: rule.id,
        ruleName: rule.name,
        severity: range.minObserved === 0 ? 'error' : 'warning',
        message: `${rule.name}: ${range.minObserved}/${rule.minHeadcount} staff (${formatTime(range.start)}–${formatTime(range.end)})`,
        startMinutes: range.start,
        endMinutes: range.end,
      });
    }

    if (rule.requiredRoleId) {
      const roleName = roleMap.get(rule.requiredRoleId)?.name ?? 'Required Role';
      for (const range of mergeSlotRanges(roleFails)) {
        violations.push({
          id: `role-${rule.id}-${range.start}`,
          ruleId: rule.id,
          ruleName: rule.name,
          severity: 'warning',
          message:
            range.minObserved === 0
              ? `No ${roleName} for ${rule.name} (${formatTime(range.start)}–${formatTime(range.end)})`
              : `${rule.name}: ${range.minObserved}/${reqRoleMin} ${roleName} (${formatTime(range.start)}–${formatTime(range.end)})`,
          startMinutes: range.start,
          endMinutes: range.end,
        });
      }
    }
  }

  return {
    date,
    hours,
    isOverride,
    slots,
    violations,
    totalShiftMinutes,
  };
}

export function evaluateWeekCoverage(
  weekDates: ISODate[],
  context: CoverageContext
): Record<ISODate, DayCoverageReport> {
  const reports: Record<ISODate, DayCoverageReport> = {};
  for (const date of weekDates) {
    reports[date] = evaluateDayCoverage(date, context);
  }
  return reports;
}
