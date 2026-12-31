import type {
  CoverageRule,
  CoverageViolation,
  Employee,
  ISODate,
  MinutesFromMidnight,
  OperatingHours,
  Role,
  Shift,
  UnavailabilityRule,
} from '../types/schedule';
import {
  formatDuration,
  getShiftDurationMinutes,
  getWeekDates,
  resolveOperatingHours,
  snapTo15,
} from './time';
import { validateShiftPlacement } from './conflicts';
import { evaluateDayCoverage, evaluateWeekCoverage } from './coverage';

export interface AutoGenerateOptions {
  mode: 'fill_gaps' | 'replace_week';
  minShiftMinutes: MinutesFromMidnight; // e.g. 240 (4h)
  maxShiftMinutes: MinutesFromMidnight; // e.g. 480 (8h)
  maxDaysPerWeek: number; // e.g. 5
  fillContractedHours: boolean; // Top up staff to contracted hours after rules are met
  allowOvertimeForCoverage: boolean; // Allow exceeding contracted hours if needed to satisfy a rule
  maxWeeklyTotalHours?: number | null; // Soft weekly total hours cap (tries to stay <=, exceeds only if required for coverage)
}

export const DEFAULT_AUTO_GENERATE_OPTIONS: AutoGenerateOptions = {
  mode: 'replace_week',
  minShiftMinutes: 240, // 4h
  maxShiftMinutes: 480, // 8h
  maxDaysPerWeek: 5,
  fillContractedHours: true,
  allowOvertimeForCoverage: false,
  maxWeeklyTotalHours: null,
};

export interface AutoGenerateContext {
  employees: Employee[];
  roles: Role[];
  operatingHours: OperatingHours;
  coverageRules: CoverageRule[];
  unavailability: UnavailabilityRule[];
  shifts: Shift[];
}

export interface EmployeeProjectedHours {
  employeeId: string;
  fullName: string;
  beforeMinutes: number;
  afterMinutes: number;
  contractedMinutes: number;
  daysScheduled: number;
}

export interface AutoGenerateResult {
  shiftsToCreate: Omit<Shift, 'id'>[];
  violationsBefore: number;
  violationsAfter: number;
  totalScheduledMinutes: number;
  budgetMinutes: number | null;
  exceedsBudget: boolean;
  employeeBreakdown: EmployeeProjectedHours[];
  warnings: string[];
}

function getAssignedMinutes(
  employeeId: string,
  weekDateSet: Set<ISODate>,
  shifts: Shift[]
): number {
  let total = 0;
  for (const s of shifts) {
    if (s.employeeId === employeeId && weekDateSet.has(s.date)) {
      total += getShiftDurationMinutes(s);
    }
  }
  return total;
}

function getWeekTotalMinutes(
  weekDateSet: Set<ISODate>,
  shifts: Shift[]
): number {
  let total = 0;
  for (const s of shifts) {
    if (weekDateSet.has(s.date)) {
      total += getShiftDurationMinutes(s);
    }
  }
  return total;
}

function getScheduledDaysSet(
  employeeId: string,
  weekDateSet: Set<ISODate>,
  shifts: Shift[]
): Set<ISODate> {
  const days = new Set<ISODate>();
  for (const s of shifts) {
    if (s.employeeId === employeeId && weekDateSet.has(s.date)) {
      days.add(s.date);
    }
  }
  return days;
}

/**
 * Builds a realistic shift window [start, end) covering [reqStart, reqEnd)
 * within store operating hours [open, close], respecting min/max shift length.
 */
function buildCandidateWindow(
  reqStart: MinutesFromMidnight,
  reqEnd: MinutesFromMidnight,
  open: MinutesFromMidnight,
  close: MinutesFromMidnight,
  minShift: MinutesFromMidnight,
  maxShift: MinutesFromMidnight,
  preferredDuration: MinutesFromMidnight
): { start: MinutesFromMidnight; end: MinutesFromMidnight } {
  const clampedReqStart = Math.max(open, reqStart);
  const clampedReqEnd = Math.min(close, reqEnd);
  const reqDur = Math.max(15, clampedReqEnd - clampedReqStart);

  const targetDur = snapTo15(
    Math.max(
      reqDur,
      Math.min(
        close - open,
        Math.max(minShift, Math.min(maxShift, preferredDuration))
      )
    )
  );

  // Anchor to opening if violation starts near open
  if (clampedReqStart <= open + 30) {
    const start = open;
    const end = Math.min(close, Math.max(clampedReqEnd, start + targetDur));
    return { start: snapTo15(start), end: snapTo15(end) };
  }

  // Anchor to closing if violation ends near close
  if (clampedReqEnd >= close - 30) {
    const end = close;
    const start = Math.max(open, Math.min(clampedReqStart, end - targetDur));
    return { start: snapTo15(start), end: snapTo15(end) };
  }

  // Otherwise center around the required window
  const extra = Math.max(0, targetDur - reqDur);
  const padLeft = snapTo15(extra / 2);
  let start = Math.max(open, clampedReqStart - padLeft);
  let end = Math.min(close, start + targetDur);
  if (end - start < targetDur) {
    start = Math.max(open, end - targetDur);
  }
  return { start: snapTo15(start), end: snapTo15(end) };
}

function getViolationTier(
  v: CoverageViolation,
  ruleMap: Map<string, CoverageRule>
): 0 | 1 | 2 {
  const rule = v.ruleId ? ruleMap.get(v.ruleId) : undefined;
  const needsRole = Boolean(
    rule?.requiredRoleId &&
      (v.id.startsWith('role-') || v.message.startsWith('No '))
  );
  if (needsRole) return 0; // Tier 0: Specific role required (e.g. Opening/Closing Keyholder)
  if (v.severity === 'error') return 1; // Tier 1: Uncovered 0-staff hours
  return 2; // Tier 2: Headcount minimum (e.g. 2nd closer or midday peak)
}

export function generateWeeklyRota(
  weekStart: ISODate,
  context: AutoGenerateContext,
  options: AutoGenerateOptions = DEFAULT_AUTO_GENERATE_OPTIONS
): AutoGenerateResult {
  const weekDates = getWeekDates(weekStart);
  const weekDateSet = new Set(weekDates);
  const activeEmployees = context.employees.filter((e) => !e.archived);
  const ruleMap = new Map(context.coverageRules.map((r) => [r.id, r]));

  const budgetMinutes =
    options.maxWeeklyTotalHours != null && options.maxWeeklyTotalHours > 0
      ? Math.round(options.maxWeeklyTotalHours * 60)
      : null;

  const specialRoleIds = new Set(
    context.coverageRules
      .filter((r) => r.enabled && r.requiredRoleId)
      .map((r) => r.requiredRoleId!)
  );

  const beforeCoverage = evaluateWeekCoverage(weekDates, context);
  const violationsBefore = Object.values(beforeCoverage).reduce(
    (sum, rep) => sum + rep.violations.length,
    0
  );

  const virtualShifts: Shift[] =
    options.mode === 'replace_week'
      ? context.shifts.filter((s) => !weekDateSet.has(s.date))
      : [...context.shifts];

  const shiftsToCreate: Omit<Shift, 'id'>[] = [];
  const warnings: string[] = [];

  if (activeEmployees.length === 0) {
    warnings.push('No active employees available to schedule.');
    const total = getWeekTotalMinutes(weekDateSet, virtualShifts);
    return {
      shiftsToCreate: [],
      violationsBefore,
      violationsAfter: violationsBefore,
      totalScheduledMinutes: total,
      budgetMinutes,
      exceedsBudget: budgetMinutes !== null && total > budgetMinutes,
      employeeBreakdown: [],
      warnings,
    };
  }

  const pushShift = (candidate: Omit<Shift, 'id'>) => {
    shiftsToCreate.push(candidate);
    virtualShifts.push({
      ...candidate,
      id: `autogen-${shiftsToCreate.length}`,
    });
  };

  const openDays = weekDates.filter(
    (d) => !resolveOperatingHours(d, context.operatingHours).config.isClosed
  );

  // =========================================================================
  // PASS 1: Global Priority Tiers across ALL 7 Days
  // Tries to stay within budgetMinutes first; if impossible to meet a coverage
  // rule under budget, falls back to allowing budget overflow so coverage holds.
  // =========================================================================
  const assignForViolation = (
    date: ISODate,
    violation: CoverageViolation,
    allowOvertime: boolean,
    respectBudget: boolean
  ): boolean => {
    const { config: hours } = resolveOperatingHours(date, context.operatingHours);
    if (hours.isClosed) return false;

    const currentWeekTotal = getWeekTotalMinutes(weekDateSet, virtualShifts);
    const budgetRemaining =
      budgetMinutes !== null ? budgetMinutes - currentWeekTotal : Infinity;

    if (respectBudget && budgetMinutes !== null && budgetRemaining < options.minShiftMinutes) {
      return false;
    }

    const rule = violation.ruleId ? ruleMap.get(violation.ruleId) : undefined;
    const requiredRoleId =
      rule?.requiredRoleId &&
      (violation.id.startsWith('role-') || violation.message.startsWith('No '))
        ? rule.requiredRoleId
        : undefined;

    const tier = getViolationTier(violation, ruleMap);

    type ScoredCandidate = {
      emp: Employee;
      start: MinutesFromMidnight;
      end: MinutesFromMidnight;
      score: number;
    };
    const candidates: ScoredCandidate[] = [];

    for (const emp of activeEmployees) {
      if (requiredRoleId && !emp.roleIds.includes(requiredRoleId)) {
        continue;
      }

      const scheduledDays = getScheduledDaysSet(emp.id, weekDateSet, virtualShifts);
      if (scheduledDays.has(date)) continue;
      if (scheduledDays.size >= options.maxDaysPerWeek) continue;

      const assigned = getAssignedMinutes(emp.id, weekDateSet, virtualShifts);
      const contracted = Math.round(emp.contractedHoursPerWeek * 60);
      const remaining = contracted - assigned;

      if (!allowOvertime && remaining < 60) continue;

      const daysLeft = Math.max(1, options.maxDaysPerWeek - scheduledDays.size);
      const rawPerDay =
        remaining > 0 ? snapTo15(remaining / daysLeft) : options.minShiftMinutes;
      const halfDay = snapTo15((hours.closeMinutes - hours.openMinutes) / 2);

      // When a weekly budget is active, size shifts more leanly (half-day for open/close, minShift for peak/extra headcount)
      let idealDur: number;
      if (budgetMinutes !== null) {
        const leanTarget =
          tier === 2
            ? Math.max(options.minShiftMinutes, violation.endMinutes - violation.startMinutes)
            : halfDay;
        idealDur = Math.max(
          options.minShiftMinutes,
          Math.min(options.maxShiftMinutes, leanTarget)
        );
      } else {
        idealDur = Math.max(
          options.minShiftMinutes,
          Math.min(
            options.maxShiftMinutes,
            rawPerDay >= halfDay
              ? rawPerDay
              : Math.min(remaining, Math.max(rawPerDay, halfDay))
          )
        );
      }

      // Smart remainder guard: avoid stranding an unusable remainder (< minShiftMinutes)
      let preferredDur = idealDur;
      if (
        remaining > options.minShiftMinutes &&
        remaining - preferredDur > 0 &&
        remaining - preferredDur < options.minShiftMinutes
      ) {
        if (remaining <= options.maxShiftMinutes && (!respectBudget || remaining <= budgetRemaining)) {
          preferredDur = remaining;
        } else {
          preferredDur = Math.max(
            options.minShiftMinutes,
            snapTo15(remaining - options.minShiftMinutes)
          );
        }
      }

      const effectiveMax =
        respectBudget && budgetMinutes !== null
          ? Math.min(options.maxShiftMinutes, Math.max(options.minShiftMinutes, snapTo15(budgetRemaining)))
          : options.maxShiftMinutes;

      const window = buildCandidateWindow(
        violation.startMinutes,
        violation.endMinutes,
        hours.openMinutes,
        hours.closeMinutes,
        options.minShiftMinutes,
        effectiveMax,
        Math.min(preferredDur, effectiveMax)
      );

      let start = window.start;
      let end = window.end;
      const dur = end - start;

      if (respectBudget && budgetMinutes !== null && dur > budgetRemaining) {
        continue;
      }

      if (!allowOvertime && dur > remaining) {
        const reqDur = violation.endMinutes - violation.startMinutes;
        if (remaining < reqDur || remaining < options.minShiftMinutes) {
          continue;
        }
        const trimmed = buildCandidateWindow(
          violation.startMinutes,
          violation.endMinutes,
          hours.openMinutes,
          hours.closeMinutes,
          options.minShiftMinutes,
          remaining,
          remaining
        );
        start = trimmed.start;
        end = trimmed.end;
        if (end - start > remaining) continue;
        if (respectBudget && budgetMinutes !== null && end - start > budgetRemaining) {
          continue;
        }
      }

      const validation = validateShiftPlacement(
        { employeeId: emp.id, date, startMinutes: start, endMinutes: end },
        {
          operatingHours: context.operatingHours,
          unavailability: context.unavailability,
          shifts: virtualShifts,
        }
      );
      if (!validation.valid) continue;

      const finalDur = end - start;
      const isSpecialist = emp.roleIds.some((rid) => specialRoleIds.has(rid));
      const remainingRatio = contracted > 0 ? remaining / contracted : 0;
      let score = remainingRatio * 1000 - scheduledDays.size * 180;
      if (!requiredRoleId && isSpecialist) {
        score -= 350;
      }
      if (Math.abs(remaining - finalDur) <= 30) {
        score += 120;
      }
      if (budgetMinutes !== null) {
        // When budget is set, prefer leaner shifts that still satisfy the rule
        score -= finalDur * 0.4;
      }
      if (allowOvertime && assigned + finalDur > contracted) {
        score -= (assigned + finalDur - contracted) * 3;
      }

      candidates.push({ emp, start, end, score });
    }

    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    pushShift({
      employeeId: best.emp.id,
      date,
      startMinutes: best.start,
      endMinutes: best.end,
    });
    return true;
  };

  for (const tier of [0, 1, 2] as const) {
    for (let safety = 0; safety < 60; safety++) {
      let placedThisRound = false;

      for (const date of openDays) {
        const report = evaluateDayCoverage(date, {
          ...context,
          shifts: virtualShifts,
        });
        const tierViolations = report.violations.filter(
          (v) => getViolationTier(v, ruleMap) <= tier
        );
        if (tierViolations.length === 0) continue;

        tierViolations.sort(
          (a, b) => getViolationTier(a, ruleMap) - getViolationTier(b, ruleMap)
        );

        for (const v of tierViolations) {
          // 1. Try within contracted hours AND within weekly budget
          if (assignForViolation(date, v, false, true)) {
            placedThisRound = true;
            break;
          }
          // 2. If budget blocked a required coverage rule, allow exceeding budget (keep within contracted hours)
          if (budgetMinutes !== null && assignForViolation(date, v, false, false)) {
            placedThisRound = true;
            break;
          }
          // 3. If overtime is permitted, try within budget then without budget
          if (options.allowOvertimeForCoverage) {
            if (assignForViolation(date, v, true, true)) {
              placedThisRound = true;
              break;
            }
            if (budgetMinutes !== null && assignForViolation(date, v, true, false)) {
              placedThisRound = true;
              break;
            }
          }
        }
      }

      if (!placedThisRound) break;
    }
  }

  // =========================================================================
  // PASS 2: Fill Remaining Contracted Hours (Strictly Respecting Weekly Budget)
  // =========================================================================
  if (options.fillContractedHours) {
    for (let round = 0; round < options.maxDaysPerWeek; round++) {
      let placedAny = false;

      const sortedEmps = [...activeEmployees].sort((a, b) => {
        const remA =
          Math.round(a.contractedHoursPerWeek * 60) -
          getAssignedMinutes(a.id, weekDateSet, virtualShifts);
        const remB =
          Math.round(b.contractedHoursPerWeek * 60) -
          getAssignedMinutes(b.id, weekDateSet, virtualShifts);
        return remB - remA;
      });

      for (const emp of sortedEmps) {
        const currentWeekTotal = getWeekTotalMinutes(weekDateSet, virtualShifts);
        const budgetRemaining =
          budgetMinutes !== null ? budgetMinutes - currentWeekTotal : Infinity;
        if (budgetMinutes !== null && budgetRemaining < options.minShiftMinutes) {
          break; // Never exceed weekly budget during optional Pass 2 top-up
        }

        const scheduledDays = getScheduledDaysSet(
          emp.id,
          weekDateSet,
          virtualShifts
        );
        if (scheduledDays.size >= options.maxDaysPerWeek) continue;

        const assigned = getAssignedMinutes(emp.id, weekDateSet, virtualShifts);
        const contracted = Math.round(emp.contractedHoursPerWeek * 60);
        const remaining = contracted - assigned;
        if (remaining < options.minShiftMinutes) continue;

        const candidateDays = openDays
          .filter((d) => !scheduledDays.has(d))
          .sort((a, b) => {
            const totA = virtualShifts
              .filter((s) => s.date === a)
              .reduce((sum, s) => sum + getShiftDurationMinutes(s), 0);
            const totB = virtualShifts
              .filter((s) => s.date === b)
              .reduce((sum, s) => sum + getShiftDurationMinutes(s), 0);
            return totA - totB;
          });

        const daysLeft = Math.max(1, options.maxDaysPerWeek - scheduledDays.size);
        let targetDur = snapTo15(
          Math.min(
            options.maxShiftMinutes,
            remaining <= options.maxShiftMinutes
              ? remaining
              : Math.max(options.minShiftMinutes, remaining / daysLeft)
          )
        );
        if (budgetMinutes !== null) {
          targetDur = Math.min(targetDur, snapTo15(budgetRemaining));
        }
        if (targetDur < options.minShiftMinutes) continue;

        let placedForEmp = false;
        for (const date of candidateDays) {
          const { config: hours } = resolveOperatingHours(
            date,
            context.operatingHours
          );
          const daySpan = hours.closeMinutes - hours.openMinutes;
          const shiftDur = Math.min(targetDur, daySpan);
          if (shiftDur < options.minShiftMinutes) continue;

          const midStart = snapTo15(
            hours.openMinutes + Math.max(0, (daySpan - shiftDur) / 2)
          );
          const templates: [MinutesFromMidnight, MinutesFromMidnight][] = [
            [hours.openMinutes, hours.openMinutes + shiftDur],
            [hours.closeMinutes - shiftDur, hours.closeMinutes],
            [midStart, midStart + shiftDur],
          ];

          for (const [start, end] of templates) {
            const validation = validateShiftPlacement(
              { employeeId: emp.id, date, startMinutes: start, endMinutes: end },
              {
                operatingHours: context.operatingHours,
                unavailability: context.unavailability,
                shifts: virtualShifts,
              }
            );
            if (validation.valid) {
              pushShift({
                employeeId: emp.id,
                date,
                startMinutes: start,
                endMinutes: end,
              });
              placedForEmp = true;
              placedAny = true;
              break;
            }
          }
          if (placedForEmp) break;
        }
      }

      if (!placedAny) break;
    }
  }

  const afterCoverage = evaluateWeekCoverage(weekDates, {
    ...context,
    shifts: virtualShifts,
  });
  const violationsAfter = Object.values(afterCoverage).reduce(
    (sum, rep) => sum + rep.violations.length,
    0
  );
  const totalScheduledMinutes = getWeekTotalMinutes(weekDateSet, virtualShifts);
  const exceedsBudget =
    budgetMinutes !== null && totalScheduledMinutes > budgetMinutes;

  if (exceedsBudget && budgetMinutes !== null) {
    warnings.push(
      `Total scheduled hours (${formatDuration(totalScheduledMinutes)}) exceed your ${formatDuration(budgetMinutes)} weekly budget by +${formatDuration(totalScheduledMinutes - budgetMinutes)} in order to satisfy coverage rules.`
    );
  }

  if (violationsAfter > 0) {
    warnings.push(
      `${violationsAfter} coverage alert${violationsAfter > 1 ? 's' : ''} could not be automatically resolved with current staff availability and contracted hour limits.`
    );
  }

  const employeeBreakdown: EmployeeProjectedHours[] = activeEmployees.map((emp) => {
    const beforeMinutes = getAssignedMinutes(emp.id, weekDateSet, context.shifts);
    const afterMinutes = getAssignedMinutes(emp.id, weekDateSet, virtualShifts);
    const daysScheduled = getScheduledDaysSet(
      emp.id,
      weekDateSet,
      virtualShifts
    ).size;
    return {
      employeeId: emp.id,
      fullName: emp.fullName,
      beforeMinutes,
      afterMinutes,
      contractedMinutes: Math.round(emp.contractedHoursPerWeek * 60),
      daysScheduled,
    };
  });

  return {
    shiftsToCreate,
    violationsBefore,
    violationsAfter,
    totalScheduledMinutes,
    budgetMinutes,
    exceedsBudget,
    employeeBreakdown,
    warnings,
  };
}
