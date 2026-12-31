import type {
  CoverageRule,
  DailyHoursConfig,
  Employee,
  ISODate,
  OperatingHours,
  Role,
  Shift,
  StoreStateData,
  UnavailabilityRule,
  Weekday,
} from '../types/schedule';

export const SCHEMA_VERSION = 1;

export function getMondayOfWeek(date: Date = new Date()): ISODate {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return formatLocalISODate(d);
}

export function formatLocalISODate(d: Date): ISODate {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysISO(iso: ISODate, days: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return formatLocalISODate(dt);
}

export function createDefaultOperatingHours(): OperatingHours {
  const weekdayConfig: DailyHoursConfig = {
    isClosed: false,
    openMinutes: 390, // 06:30
    closeMinutes: 1110, // 18:30
  };
  const lateCloseConfig: DailyHoursConfig = {
    isClosed: false,
    openMinutes: 390, // 06:30
    closeMinutes: 1125, // 18:45
  };

  const weeklyDefaults: Record<Weekday, DailyHoursConfig> = {
    mon: { ...weekdayConfig },
    tue: { ...weekdayConfig },
    wed: { ...weekdayConfig },
    thu: { ...weekdayConfig },
    fri: { ...lateCloseConfig },
    sat: { ...lateCloseConfig },
    sun: { isClosed: false, openMinutes: 450, closeMinutes: 1080 }, // 07:30 - 18:00
  };

  return {
    weeklyDefaults,
    dateOverrides: {},
  };
}

export function createEmptyStoreData(): StoreStateData {
  return {
    schemaVersion: SCHEMA_VERSION,
    storeName: 'ShiftPro Store',
    roles: [
      { id: 'role-manager', name: 'Manager', color: '#818CF8', sortOrder: 0 },
      { id: 'role-keyholder', name: 'Supervisor / Keyholder', color: '#38BDF8', sortOrder: 1 },
      { id: 'role-staff', name: 'Staff', color: '#94A3B8', sortOrder: 2 },
    ],
    employees: [],
    operatingHours: createDefaultOperatingHours(),
    coverageRules: [],
    unavailability: [],
    shifts: [],
  };
}

export function createDemoStoreData(referenceMonday?: ISODate): StoreStateData {
  const monday = referenceMonday ?? getMondayOfWeek();
  const d = (offset: number) => addDaysISO(monday, offset);

  const roles: Role[] = [
    { id: 'role-manager', name: 'Manager', color: '#818CF8', sortOrder: 0 },
    { id: 'role-keyholder', name: 'Supervisor / Keyholder', color: '#38BDF8', sortOrder: 1 },
    { id: 'role-staff', name: 'Staff', color: '#94A3B8', sortOrder: 2 },
  ];

  const employees: Employee[] = [
    {
      id: 'emp-1',
      fullName: 'Sarah Jenkins',
      colorAccent: '#818CF8',
      roleIds: ['role-manager', 'role-keyholder'],
      contractedHoursPerWeek: 40,
      archived: false,
      createdAt: '2026-01-01T09:00:00Z',
    },
    {
      id: 'emp-2',
      fullName: 'Marcus Chen',
      colorAccent: '#38BDF8',
      roleIds: ['role-keyholder'],
      contractedHoursPerWeek: 37.5,
      archived: false,
      createdAt: '2026-01-01T09:00:00Z',
    },
    {
      id: 'emp-3',
      fullName: 'Priya Patel',
      colorAccent: '#34D399',
      roleIds: ['role-keyholder'],
      contractedHoursPerWeek: 30,
      archived: false,
      createdAt: '2026-01-01T09:00:00Z',
    },
    {
      id: 'emp-4',
      fullName: 'Liam O\'Connor',
      colorAccent: '#FBBF24',
      roleIds: ['role-staff'],
      contractedHoursPerWeek: 24,
      archived: false,
      createdAt: '2026-01-01T09:00:00Z',
    },
    {
      id: 'emp-5',
      fullName: 'Chloe Bennett',
      colorAccent: '#F472B6',
      roleIds: ['role-staff'],
      contractedHoursPerWeek: 20,
      archived: false,
      createdAt: '2026-01-01T09:00:00Z',
    },
    {
      id: 'emp-6',
      fullName: 'Noah Williams',
      colorAccent: '#A78BFA',
      roleIds: ['role-staff'],
      contractedHoursPerWeek: 16,
      archived: false,
      createdAt: '2026-01-01T09:00:00Z',
    },
  ];

  const operatingHours = createDefaultOperatingHours();
  // Example date-specific override: Thursday closes at 18:45 this week
  operatingHours.dateOverrides[d(3)] = {
    isClosed: false,
    openMinutes: 390,
    closeMinutes: 1125, // 18:45
  };

  const coverageRules: CoverageRule[] = [
    {
      id: 'rule-open-keyholder',
      name: 'Opening Keyholder',
      enabled: true,
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
      scope: { type: 'opening', windowMinutes: 60 },
      minHeadcount: 1,
      requiredRoleId: 'role-keyholder',
      minRoleCount: 1,
    },
    {
      id: 'rule-weekday-close',
      name: 'Weekday Closing Keyholder',
      enabled: true,
      days: ['mon', 'tue', 'wed', 'thu', 'fri'],
      scope: { type: 'closing', windowMinutes: 60 },
      minHeadcount: 1,
      requiredRoleId: 'role-keyholder',
      minRoleCount: 1,
    },
    {
      id: 'rule-weekend-close',
      name: 'Weekend Closing Pair',
      enabled: true,
      days: ['sat', 'sun'],
      scope: { type: 'closing', windowMinutes: 90 },
      minHeadcount: 2,
      requiredRoleId: 'role-keyholder',
      minRoleCount: 1,
    },
    {
      id: 'rule-midday-peak',
      name: 'Midday Peak Floor',
      enabled: true,
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
      scope: { type: 'custom', startMinutes: 660, endMinutes: 900 }, // 11:00 - 15:00
      minHeadcount: 2,
    },
  ];

  const unavailability: UnavailabilityRule[] = [
    {
      id: 'unavail-1',
      employeeId: 'emp-4',
      kind: 'recurring',
      weekday: 'tue',
      allDay: false,
      startMinutes: 540, // 09:00
      endMinutes: 780, // 13:00
      reason: 'Uni lecture',
    },
    {
      id: 'unavail-2',
      employeeId: 'emp-4',
      kind: 'recurring',
      weekday: 'sun',
      allDay: true,
      reason: 'Unavailable Sundays',
    },
    {
      id: 'unavail-3',
      employeeId: 'emp-5',
      kind: 'recurring',
      weekday: 'thu',
      allDay: false,
      startMinutes: 390,
      endMinutes: 720, // 06:30 - 12:00
      reason: 'College',
    },
    {
      id: 'unavail-4',
      employeeId: 'emp-3',
      kind: 'one_off',
      startDate: d(2), // Wednesday
      endDate: d(2),
      allDay: false,
      startMinutes: 840, // 14:00+
      endMinutes: 1140,
      reason: 'Dentist appointment',
    },
    {
      id: 'unavail-5',
      employeeId: 'emp-6',
      kind: 'one_off',
      startDate: d(0), // Mon-Tue
      endDate: d(1),
      allDay: true,
      reason: 'Annual leave',
    },
  ];

  const shifts: Shift[] = [
    // Sarah Jenkins (40h contracted) - Mon-Fri 06:30-14:30 (8h x 5 = 40h exact)
    { id: 'sh-1', employeeId: 'emp-1', date: d(0), startMinutes: 390, endMinutes: 870 },
    { id: 'sh-2', employeeId: 'emp-1', date: d(1), startMinutes: 390, endMinutes: 870 },
    { id: 'sh-3', employeeId: 'emp-1', date: d(2), startMinutes: 390, endMinutes: 870 },
    { id: 'sh-4', employeeId: 'emp-1', date: d(3), startMinutes: 390, endMinutes: 870 },
    { id: 'sh-5', employeeId: 'emp-1', date: d(4), startMinutes: 390, endMinutes: 870 },

    // Marcus Chen (37.5h) - Mon, Tue, Thu, Fri, Sat closings (some >6h)
    { id: 'sh-6', employeeId: 'emp-2', date: d(0), startMinutes: 660, endMinutes: 1110 }, // 11:00-18:30 (7.5h)
    { id: 'sh-7', employeeId: 'emp-2', date: d(1), startMinutes: 660, endMinutes: 1110 }, // 7.5h
    { id: 'sh-8', employeeId: 'emp-2', date: d(3), startMinutes: 675, endMinutes: 1125 }, // 11:15-18:45 (7.5h)
    { id: 'sh-9', employeeId: 'emp-2', date: d(4), startMinutes: 675, endMinutes: 1125 }, // 7.5h
    { id: 'sh-10', employeeId: 'emp-2', date: d(5), startMinutes: 675, endMinutes: 1125 }, // 7.5h (total 37.5h)

    // Priya Patel (30h) - Wed morning, Sat open, Sun full
    { id: 'sh-11', employeeId: 'emp-3', date: d(2), startMinutes: 480, endMinutes: 840 }, // 08:00-14:00 (6h exact - no break)
    { id: 'sh-12', employeeId: 'emp-3', date: d(2), startMinutes: 840, endMinutes: 1110, overrideConflict: { acknowledgedAt: '2026-12-06T10:00:00Z', reasons: ['Unavailable 14:00–19:00 (Dentist appointment)'] } },
    { id: 'sh-13', employeeId: 'emp-3', date: d(5), startMinutes: 390, endMinutes: 840 }, // 06:30-14:00 (7.5h)
    { id: 'sh-14', employeeId: 'emp-3', date: d(6), startMinutes: 450, endMinutes: 1080 }, // 07:30-18:00 (10.5h)

    // Liam O'Connor (24h) - Mon, Wed, Fri
    { id: 'sh-15', employeeId: 'emp-4', date: d(0), startMinutes: 660, endMinutes: 1020 }, // 6h
    { id: 'sh-16', employeeId: 'emp-4', date: d(2), startMinutes: 660, endMinutes: 1035 }, // 6h 15m (>6h break!)
    { id: 'sh-17', employeeId: 'emp-4', date: d(4), startMinutes: 660, endMinutes: 1125 }, // 7h 45m

    // Chloe Bennett (20h) - Tue, Thu afternoon, Sat
    { id: 'sh-18', employeeId: 'emp-5', date: d(1), startMinutes: 660, endMinutes: 1020 }, // 6h
    { id: 'sh-19', employeeId: 'emp-5', date: d(3), startMinutes: 720, endMinutes: 1125 }, // 6h 45m
    { id: 'sh-20', employeeId: 'emp-5', date: d(5), startMinutes: 660, endMinutes: 1125 }, // 7h 45m (total 20.5h -> +0.5h overtime!)

    // Noah Williams (16h) - Sat midday (intentionally leaving Sun closing at 1/2 staff so user sees live Weekend Closing alert!)
    { id: 'sh-21', employeeId: 'emp-6', date: d(5), startMinutes: 600, endMinutes: 960 }, // 6h
  ];

  return {
    schemaVersion: SCHEMA_VERSION,
    storeName: 'Northside Coffee & Bakery',
    roles,
    employees,
    operatingHours,
    coverageRules,
    unavailability,
    shifts,
  };
}
