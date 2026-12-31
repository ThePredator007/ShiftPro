import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { del, get, set } from 'idb-keyval';
import type {
  ActiveView,
  CoverageRule,
  DailyHoursConfig,
  Employee,
  ISODate,
  Role,
  Shift,
  StoreStateData,
  UnavailabilityRule,
  Weekday,
} from '../types/schedule';
import {
  addDaysISO,
  createDemoStoreData,
  createEmptyStoreData,
  getMondayOfWeek,
  SCHEMA_VERSION,
} from '../data/seed';

// IndexedDB storage adapter with safe fallback to localStorage (works offline over file:// on macOS Safari & Chrome)
const idbStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    try {
      const value = await get<string>(name);
      return value ?? null;
    } catch {
      try {
        return localStorage.getItem(name);
      } catch {
        return null;
      }
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    try {
      await set(name, value);
    } catch {
      try {
        localStorage.setItem(name, value);
      } catch {
        // Ignore storage errors in restricted private file:// contexts
      }
    }
  },
  removeItem: async (name: string): Promise<void> => {
    try {
      await del(name);
    } catch {
      try {
        localStorage.removeItem(name);
      } catch {
        // Ignore
      }
    }
  },
};

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface ScheduleStore extends StoreStateData {
  // UI navigation state
  weekStart: ISODate;
  activeView: ActiveView;
  selectedDate: ISODate;
  roleFilterId: string | 'all';
  groupByRole: boolean;
  showArchived: boolean;
  hydrated: boolean;

  // Navigation actions
  setWeekStart: (monday: ISODate) => void;
  navigateWeek: (deltaWeeks: number) => void;
  goToCurrentWeek: () => void;
  setActiveView: (view: ActiveView) => void;
  setSelectedDate: (date: ISODate) => void;
  setRoleFilterId: (roleId: string | 'all') => void;
  setGroupByRole: (group: boolean) => void;
  setShowArchived: (show: boolean) => void;
  setStoreName: (name: string) => void;
  setWeeklyHoursBudget: (hours: number | null) => void;
  setHydrated: (hydrated: boolean) => void;

  // Role CRUD
  addRole: (role: Omit<Role, 'id' | 'sortOrder'>) => string;
  updateRole: (id: string, patch: Partial<Omit<Role, 'id'>>) => void;
  deleteRole: (id: string) => void;

  // Employee CRUD
  addEmployee: (emp: Omit<Employee, 'id' | 'createdAt' | 'archived'>) => string;
  updateEmployee: (id: string, patch: Partial<Omit<Employee, 'id' | 'createdAt'>>) => void;
  toggleArchiveEmployee: (id: string) => void;

  // Operating Hours
  updateWeeklyHours: (weekday: Weekday, config: DailyHoursConfig) => void;
  setDateHoursOverride: (date: ISODate, config: DailyHoursConfig) => void;
  clearDateHoursOverride: (date: ISODate) => void;

  // Coverage Rules
  addCoverageRule: (rule: Omit<CoverageRule, 'id'>) => string;
  updateCoverageRule: (id: string, patch: Partial<Omit<CoverageRule, 'id'>>) => void;
  toggleCoverageRule: (id: string) => void;
  deleteCoverageRule: (id: string) => void;

  // Unavailability
  addUnavailability: (rule: Omit<UnavailabilityRule, 'id'>) => string;
  updateUnavailability: (id: string, rule: UnavailabilityRule) => void;
  deleteUnavailability: (id: string) => void;

  // Shifts
  addShift: (shift: Omit<Shift, 'id'>) => string;
  addShiftsBulk: (shifts: Omit<Shift, 'id'>[]) => string[];
  updateShift: (id: string, patch: Partial<Omit<Shift, 'id'>>) => void;
  deleteShift: (id: string) => void;
  deleteShiftsInWeek: (monday: ISODate) => void;

  // Workspace Data Management
  exportJSON: () => string;
  importJSON: (json: string) => { ok: boolean; error?: string };
  loadDemoData: () => void;
  clearWorkspace: () => void;
}

const initialMonday = getMondayOfWeek();
const initialDemo = createDemoStoreData(initialMonday);

export const useScheduleStore = create<ScheduleStore>()(
  persist(
    (setState, getState) => ({
      ...initialDemo,
      weekStart: initialMonday,
      activeView: 'weekly',
      selectedDate: initialMonday,
      roleFilterId: 'all',
      groupByRole: false,
      showArchived: false,
      hydrated: false,

      setHydrated: (hydrated) => setState({ hydrated }),

      setWeekStart: (monday) =>
        setState({
          weekStart: monday,
          selectedDate: monday,
        }),

      navigateWeek: (deltaWeeks) => {
        const nextMonday = addDaysISO(getState().weekStart, deltaWeeks * 7);
        setState({
          weekStart: nextMonday,
          selectedDate: nextMonday,
        });
      },

      goToCurrentWeek: () => {
        const monday = getMondayOfWeek();
        setState({
          weekStart: monday,
          selectedDate: monday,
        });
      },

      setActiveView: (activeView) => setState({ activeView }),
      setSelectedDate: (selectedDate) => setState({ selectedDate }),
      setRoleFilterId: (roleFilterId) => setState({ roleFilterId }),
      setGroupByRole: (groupByRole) => setState({ groupByRole }),
      setShowArchived: (showArchived) => setState({ showArchived }),
      setStoreName: (storeName) => setState({ storeName }),
      setWeeklyHoursBudget: (weeklyHoursBudget) => setState({ weeklyHoursBudget }),

      // Roles
      addRole: (role) => {
        const id = uid('role');
        setState((s) => ({
          roles: [...s.roles, { ...role, id, sortOrder: s.roles.length }],
        }));
        return id;
      },
      updateRole: (id, patch) =>
        setState((s) => ({
          roles: s.roles.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        })),
      deleteRole: (id) =>
        setState((s) => ({
          roles: s.roles.filter((r) => r.id !== id),
          employees: s.employees.map((e) => ({
            ...e,
            roleIds: e.roleIds.filter((rid) => rid !== id),
          })),
          coverageRules: s.coverageRules.map((c) =>
            c.requiredRoleId === id ? { ...c, requiredRoleId: undefined } : c
          ),
          roleFilterId: s.roleFilterId === id ? 'all' : s.roleFilterId,
        })),

      // Employees
      addEmployee: (emp) => {
        const id = uid('emp');
        setState((s) => ({
          employees: [
            ...s.employees,
            { ...emp, id, archived: false, createdAt: new Date().toISOString() },
          ],
        }));
        return id;
      },
      updateEmployee: (id, patch) =>
        setState((s) => ({
          employees: s.employees.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        })),
      toggleArchiveEmployee: (id) =>
        setState((s) => ({
          employees: s.employees.map((e) =>
            e.id === id ? { ...e, archived: !e.archived } : e
          ),
        })),

      // Operating Hours
      updateWeeklyHours: (weekday, config) =>
        setState((s) => ({
          operatingHours: {
            ...s.operatingHours,
            weeklyDefaults: {
              ...s.operatingHours.weeklyDefaults,
              [weekday]: config,
            },
          },
        })),
      setDateHoursOverride: (date, config) =>
        setState((s) => ({
          operatingHours: {
            ...s.operatingHours,
            dateOverrides: {
              ...s.operatingHours.dateOverrides,
              [date]: config,
            },
          },
        })),
      clearDateHoursOverride: (date) =>
        setState((s) => {
          const next = { ...s.operatingHours.dateOverrides };
          delete next[date];
          return {
            operatingHours: {
              ...s.operatingHours,
              dateOverrides: next,
            },
          };
        }),

      // Coverage Rules
      addCoverageRule: (rule) => {
        const id = uid('rule');
        setState((s) => ({
          coverageRules: [...s.coverageRules, { ...rule, id }],
        }));
        return id;
      },
      updateCoverageRule: (id, patch) =>
        setState((s) => ({
          coverageRules: s.coverageRules.map((r) =>
            r.id === id ? { ...r, ...patch } : r
          ),
        })),
      toggleCoverageRule: (id) =>
        setState((s) => ({
          coverageRules: s.coverageRules.map((r) =>
            r.id === id ? { ...r, enabled: !r.enabled } : r
          ),
        })),
      deleteCoverageRule: (id) =>
        setState((s) => ({
          coverageRules: s.coverageRules.filter((r) => r.id !== id),
        })),

      // Unavailability
      addUnavailability: (rule) => {
        const id = uid('unavail');
        setState((s) => ({
          unavailability: [...s.unavailability, { ...rule, id } as UnavailabilityRule],
        }));
        return id;
      },
      updateUnavailability: (id, rule) =>
        setState((s) => ({
          unavailability: s.unavailability.map((u) => (u.id === id ? rule : u)),
        })),
      deleteUnavailability: (id) =>
        setState((s) => ({
          unavailability: s.unavailability.filter((u) => u.id !== id),
        })),

      // Shifts
      addShift: (shift) => {
        const id = uid('sh');
        setState((s) => ({
          shifts: [...s.shifts, { ...shift, id }],
        }));
        return id;
      },
      addShiftsBulk: (newShifts) => {
        const created = newShifts.map((sh) => ({ ...sh, id: uid('sh') }));
        setState((s) => ({
          shifts: [...s.shifts, ...created],
        }));
        return created.map((c) => c.id);
      },
      updateShift: (id, patch) =>
        setState((s) => ({
          shifts: s.shifts.map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)),
        })),
      deleteShift: (id) =>
        setState((s) => ({
          shifts: s.shifts.filter((sh) => sh.id !== id),
        })),
      deleteShiftsInWeek: (monday) => {
        const dates = new Set(Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i)));
        setState((s) => ({
          shifts: s.shifts.filter((sh) => !dates.has(sh.date)),
        }));
      },

      // Data Management
      exportJSON: () => {
        const s = getState();
        const payload: StoreStateData = {
          schemaVersion: SCHEMA_VERSION,
          storeName: s.storeName,
          weeklyHoursBudget: s.weeklyHoursBudget ?? null,
          roles: s.roles,
          employees: s.employees,
          operatingHours: s.operatingHours,
          coverageRules: s.coverageRules,
          unavailability: s.unavailability,
          shifts: s.shifts,
        };
        return JSON.stringify(payload, null, 2);
      },

      importJSON: (json: string) => {
        try {
          const parsed = JSON.parse(json) as Partial<StoreStateData>;
          if (
            !parsed ||
            !Array.isArray(parsed.roles) ||
            !Array.isArray(parsed.employees) ||
            !parsed.operatingHours ||
            !Array.isArray(parsed.coverageRules) ||
            !Array.isArray(parsed.unavailability) ||
            !Array.isArray(parsed.shifts)
          ) {
            return { ok: false, error: 'Invalid ShiftPro backup structure.' };
          }
          setState({
            schemaVersion: parsed.schemaVersion ?? SCHEMA_VERSION,
            storeName: parsed.storeName ?? 'ShiftPro Store',
            weeklyHoursBudget: parsed.weeklyHoursBudget ?? null,
            roles: parsed.roles,
            employees: parsed.employees,
            operatingHours: parsed.operatingHours,
            coverageRules: parsed.coverageRules,
            unavailability: parsed.unavailability,
            shifts: parsed.shifts,
          });
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to parse JSON file.',
          };
        }
      },

      loadDemoData: () => {
        const monday = getState().weekStart;
        const demo = createDemoStoreData(monday);
        setState({ ...demo });
      },

      clearWorkspace: () => {
        const empty = createEmptyStoreData();
        setState({ ...empty });
      },
    }),
    {
      name: 'shiftpro-store-v1',
      storage: createJSONStorage(() => idbStorage),
      partialize: (state) => ({
        schemaVersion: state.schemaVersion,
        storeName: state.storeName,
        weeklyHoursBudget: state.weeklyHoursBudget ?? null,
        roles: state.roles,
        employees: state.employees,
        operatingHours: state.operatingHours,
        coverageRules: state.coverageRules,
        unavailability: state.unavailability,
        shifts: state.shifts,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated(true);
      },
    }
  )
);
