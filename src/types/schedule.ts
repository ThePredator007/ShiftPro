export type ISODate = string; // 'YYYY-MM-DD'
export type MinutesFromMidnight = number; // Multiple of 15 (0..1440)
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

export const WEEKDAY_FULL_LABELS: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export interface Role {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface Employee {
  id: string;
  fullName: string;
  colorAccent: string;
  roleIds: string[];
  contractedHoursPerWeek: number;
  archived: boolean;
  createdAt: string;
}

export interface DailyHoursConfig {
  isClosed: boolean;
  openMinutes: MinutesFromMidnight;
  closeMinutes: MinutesFromMidnight;
}

export interface OperatingHours {
  weeklyDefaults: Record<Weekday, DailyHoursConfig>;
  dateOverrides: Record<ISODate, DailyHoursConfig>;
}

export type CoverageScope =
  | { type: 'opening'; windowMinutes: number }
  | { type: 'closing'; windowMinutes: number }
  | { type: 'full_day' }
  | {
      type: 'custom';
      startMinutes: MinutesFromMidnight;
      endMinutes: MinutesFromMidnight | 'close';
    };

export interface CoverageRule {
  id: string;
  name: string;
  enabled: boolean;
  days: Weekday[];
  scope: CoverageScope;
  minHeadcount: number;
  requiredRoleId?: string;
  minRoleCount?: number;
}

export type UnavailabilityRule =
  | {
      id: string;
      employeeId: string;
      kind: 'recurring';
      weekday: Weekday;
      allDay: boolean;
      startMinutes?: MinutesFromMidnight;
      endMinutes?: MinutesFromMidnight;
      reason?: string;
    }
  | {
      id: string;
      employeeId: string;
      kind: 'one_off';
      startDate: ISODate;
      endDate: ISODate;
      allDay: boolean;
      startMinutes?: MinutesFromMidnight;
      endMinutes?: MinutesFromMidnight;
      reason?: string;
    };

export interface ShiftConflictOverride {
  acknowledgedAt: string;
  reasons: string[];
}

export interface Shift {
  id: string;
  employeeId: string;
  date: ISODate;
  startMinutes: MinutesFromMidnight;
  endMinutes: MinutesFromMidnight;
  notes?: string;
  overrideConflict?: ShiftConflictOverride;
}

export interface ExportOptions {
  theme: 'dark' | 'light';
  showContractedHours: boolean;
  showBreakBadges: boolean;
  showUnavailabilityBlocks: boolean;
  showUnavailabilityReasons: boolean;
  showDailyTotals: boolean;
}

export interface StoreStateData {
  schemaVersion: number;
  storeName: string;
  weeklyHoursBudget?: number | null;
  roles: Role[];
  employees: Employee[];
  operatingHours: OperatingHours;
  coverageRules: CoverageRule[];
  unavailability: UnavailabilityRule[];
  shifts: Shift[];
}

export type ActiveView = 'weekly' | 'daily';

export type ConflictType =
  | 'unavailability'
  | 'double_booking'
  | 'outside_operating_hours';

export interface ShiftConflictItem {
  type: ConflictType;
  message: string;
  overridable: boolean;
  startMinutes?: MinutesFromMidnight;
  endMinutes?: MinutesFromMidnight;
  reason?: string;
}

export interface ShiftValidationResult {
  valid: boolean;
  hardBlocked: boolean;
  conflicts: ShiftConflictItem[];
}

export interface ResolvedUnavailabilityBlock {
  ruleId: string;
  kind: 'recurring' | 'one_off';
  allDay: boolean;
  startMinutes: MinutesFromMidnight;
  endMinutes: MinutesFromMidnight;
  reason?: string;
}

export interface CoverageViolation {
  id: string;
  ruleId?: string;
  ruleName: string;
  severity: 'error' | 'warning';
  message: string;
  startMinutes: MinutesFromMidnight;
  endMinutes: MinutesFromMidnight;
}

export interface SlotCoverageSnapshot {
  slotStart: MinutesFromMidnight;
  slotEnd: MinutesFromMidnight;
  headcount: number;
  roleCounts: Record<string, number>;
  hasViolation: boolean;
  isUncovered: boolean;
}

export interface DayCoverageReport {
  date: ISODate;
  hours: DailyHoursConfig;
  isOverride: boolean;
  slots: SlotCoverageSnapshot[];
  violations: CoverageViolation[];
  totalShiftMinutes: number;
}
