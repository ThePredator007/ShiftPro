import type {
  Employee,
  ISODate,
  MinutesFromMidnight,
  OperatingHours,
  Shift,
  UnavailabilityRule,
} from '../types/schedule';
import { getShiftDurationMinutes } from './time';
import { validateShiftPlacement } from './conflicts';

export type ContractStatus = 'under' | 'exact' | 'over';

export interface EmployeeWeekHours {
  employeeId: string;
  assignedMinutes: number;
  contractedMinutes: number;
  deltaMinutes: number;
  status: ContractStatus;
  progressPct: number;
}

export interface WeeklySummaryMetrics {
  totalScheduledMinutes: number;
  totalContractedMinutes: number;
  deltaMinutes: number;
  dailyTotals: Record<ISODate, number>;
}

export function computeEmployeeWeekHours(
  employee: Employee,
  weekDates: ISODate[],
  shifts: Shift[]
): EmployeeWeekHours {
  const dateSet = new Set(weekDates);
  let assignedMinutes = 0;

  for (const sh of shifts) {
    if (sh.employeeId === employee.id && dateSet.has(sh.date)) {
      assignedMinutes += getShiftDurationMinutes(sh);
    }
  }

  const contractedMinutes = Math.round(employee.contractedHoursPerWeek * 60);
  const deltaMinutes = assignedMinutes - contractedMinutes;

  let status: ContractStatus = 'exact';
  if (deltaMinutes < 0) status = 'under';
  else if (deltaMinutes > 0) status = 'over';

  const progressPct =
    contractedMinutes > 0
      ? Math.min(100, Math.round((assignedMinutes / contractedMinutes) * 100))
      : assignedMinutes > 0
        ? 100
        : 0;

  return {
    employeeId: employee.id,
    assignedMinutes,
    contractedMinutes,
    deltaMinutes,
    status,
    progressPct,
  };
}

export function computeWeeklySummary(
  employees: Employee[],
  weekDates: ISODate[],
  shifts: Shift[]
): WeeklySummaryMetrics {
  const dailyTotals: Record<ISODate, number> = {};
  for (const d of weekDates) {
    dailyTotals[d] = 0;
  }

  let totalScheduledMinutes = 0;
  for (const sh of shifts) {
    if (dailyTotals[sh.date] !== undefined) {
      const dur = getShiftDurationMinutes(sh);
      dailyTotals[sh.date] += dur;
      totalScheduledMinutes += dur;
    }
  }

  const totalContractedMinutes = employees
    .filter((e) => !e.archived)
    .reduce((acc, e) => acc + Math.round(e.contractedHoursPerWeek * 60), 0);

  return {
    totalScheduledMinutes,
    totalContractedMinutes,
    deltaMinutes: totalScheduledMinutes - totalContractedMinutes,
    dailyTotals,
  };
}

export interface AvailableEmployeeSuggestion {
  employee: Employee;
  assignedMinutes: number;
  contractedMinutes: number;
  remainingMinutes: number;
}

export function findAvailableEmployees(
  date: ISODate,
  startMinutes: MinutesFromMidnight,
  endMinutes: MinutesFromMidnight,
  weekDates: ISODate[],
  data: {
    employees: Employee[];
    operatingHours: OperatingHours;
    unavailability: UnavailabilityRule[];
    shifts: Shift[];
  },
  roleFilterId?: string | 'all'
): AvailableEmployeeSuggestion[] {
  const suggestions: AvailableEmployeeSuggestion[] = [];

  for (const emp of data.employees) {
    if (emp.archived) continue;
    if (roleFilterId && roleFilterId !== 'all' && !emp.roleIds.includes(roleFilterId)) {
      continue;
    }

    const validation = validateShiftPlacement(
      { employeeId: emp.id, date, startMinutes, endMinutes },
      {
        operatingHours: data.operatingHours,
        unavailability: data.unavailability,
        shifts: data.shifts,
      }
    );

    // Exclude anyone with double-booking or unavailability overlap
    const hasBlockingOrUnavail = validation.conflicts.some(
      (c) => c.type === 'double_booking' || c.type === 'unavailability'
    );
    if (hasBlockingOrUnavail) continue;

    const hours = computeEmployeeWeekHours(emp, weekDates, data.shifts);
    suggestions.push({
      employee: emp,
      assignedMinutes: hours.assignedMinutes,
      contractedMinutes: hours.contractedMinutes,
      remainingMinutes: hours.contractedMinutes - hours.assignedMinutes,
    });
  }

  // Sort by most remaining contracted hours descending, then alphabetically
  return suggestions.sort((a, b) => {
    if (b.remainingMinutes !== a.remainingMinutes) {
      return b.remainingMinutes - a.remainingMinutes;
    }
    return a.employee.fullName.localeCompare(b.employee.fullName);
  });
}
