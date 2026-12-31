import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CalendarOff,
  Edit3,
  Plus,
  Repeat,
  Tag,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import {
  WEEKDAYS,
  WEEKDAY_FULL_LABELS,
  WEEKDAY_LABELS,
  type Employee,
  type UnavailabilityRule,
  type Weekday,
} from '../../types/schedule';
import { formatTime } from '../../engine/time';
import {
  ACCENT_COLORS,
  Drawer,
  RoleBadge,
  TimeSelect,
} from '../ui/Primitives';

interface StaffDrawerProps {
  open: boolean;
  onClose: () => void;
  initialEmployeeId?: string | null;
}

export function StaffDrawer({ open, onClose, initialEmployeeId }: StaffDrawerProps) {
  const {
    employees,
    roles,
    unavailability,
    weekStart,
    addEmployee,
    updateEmployee,
    toggleArchiveEmployee,
    addRole,
    updateRole,
    deleteRole,
    addUnavailability,
    deleteUnavailability,
  } = useScheduleStore();

  const [tab, setTab] = useState<'staff' | 'roles'>('staff');
  const [editingEmpId, setEditingEmpId] = useState<string | 'new' | null>(null);
  const [unavailEmpId, setUnavailEmpId] = useState<string | null>(
    initialEmployeeId ?? null
  );

  // Employee form state
  const [fullName, setFullName] = useState('');
  const [colorAccent, setColorAccent] = useState(ACCENT_COLORS[0]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [contractedHours, setContractedHours] = useState('24');

  // Unavailability form state
  const [uKind, setUKind] = useState<'recurring' | 'one_off'>('recurring');
  const [uWeekday, setUWeekday] = useState<Weekday>('tue');
  const [uStartDate, setUStartDate] = useState(weekStart);
  const [uEndDate, setUEndDate] = useState(weekStart);
  const [uAllDay, setUAllDay] = useState(false);
  const [uStartMins, setUStartMins] = useState(540); // 09:00
  const [uEndMins, setUEndMins] = useState(780); // 13:00
  const [uReason, setUReason] = useState('');

  // Role form state
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState(ACCENT_COLORS[1]);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editingRoleName, setEditingRoleName] = useState('');

  const startNewEmployee = () => {
    setEditingEmpId('new');
    setUnavailEmpId(null);
    setFullName('');
    setColorAccent(ACCENT_COLORS[employees.length % ACCENT_COLORS.length]);
    setSelectedRoleIds(roles.length > 0 ? [roles[roles.length - 1].id] : []);
    setContractedHours('24');
  };

  const startEditEmployee = (emp: Employee) => {
    setEditingEmpId(emp.id);
    setUnavailEmpId(null);
    setFullName(emp.fullName);
    setColorAccent(emp.colorAccent);
    setSelectedRoleIds([...emp.roleIds]);
    setContractedHours(String(emp.contractedHoursPerWeek));
  };

  const handleSaveEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (!trimmed) return;
    const hoursNum = Math.max(0, Math.min(80, Number(contractedHours) || 0));

    if (editingEmpId === 'new') {
      addEmployee({
        fullName: trimmed,
        colorAccent,
        roleIds: selectedRoleIds,
        contractedHoursPerWeek: hoursNum,
      });
    } else if (editingEmpId) {
      updateEmployee(editingEmpId, {
        fullName: trimmed,
        colorAccent,
        roleIds: selectedRoleIds,
        contractedHoursPerWeek: hoursNum,
      });
    }
    setEditingEmpId(null);
  };

  const handleAddUnavailability = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unavailEmpId) return;
    if (!uAllDay && uEndMins <= uStartMins) return;

    if (uKind === 'recurring') {
      const rule: Omit<Extract<UnavailabilityRule, { kind: 'recurring' }>, 'id'> = {
        employeeId: unavailEmpId,
        kind: 'recurring',
        weekday: uWeekday,
        allDay: uAllDay,
        startMinutes: uAllDay ? undefined : uStartMins,
        endMinutes: uAllDay ? undefined : uEndMins,
        reason: uReason.trim() || undefined,
      };
      addUnavailability(rule);
    } else {
      const end = uEndDate < uStartDate ? uStartDate : uEndDate;
      const rule: Omit<Extract<UnavailabilityRule, { kind: 'one_off' }>, 'id'> = {
        employeeId: unavailEmpId,
        kind: 'one_off',
        startDate: uStartDate,
        endDate: end,
        allDay: uAllDay,
        startMinutes: uAllDay ? undefined : uStartMins,
        endMinutes: uAllDay ? undefined : uEndMins,
        reason: uReason.trim() || undefined,
      };
      addUnavailability(rule);
    }
    setUReason('');
  };

  const activeEmployeeForUnavail = employees.find((e) => e.id === unavailEmpId);
  const empUnavailList = unavailability.filter((u) => u.employeeId === unavailEmpId);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Staff, Roles & Unavailability"
      subtitle="Manage team members, weekly contracted hours, roles, and blocked times."
      widthClass="max-w-2xl"
    >
      {/* Tabs */}
      <div className="mb-5 flex items-center justify-between border-b border-[#2A3142] pb-3">
        <div className="flex gap-1 rounded-lg bg-[#0F1117] p-1">
          <button
            type="button"
            onClick={() => setTab('staff')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === 'staff'
                ? 'bg-[#1E2330] text-[#E6EAF2] shadow-sm'
                : 'text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Team ({employees.filter((e) => !e.archived).length})
          </button>
          <button
            type="button"
            onClick={() => setTab('roles')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === 'roles'
                ? 'bg-[#1E2330] text-[#E6EAF2] shadow-sm'
                : 'text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Roles ({roles.length})
          </button>
        </div>

        {tab === 'staff' && (
          <button
            type="button"
            onClick={startNewEmployee}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Employee
          </button>
        )}
      </div>

      {tab === 'staff' && (
        <div className="space-y-4">
          {/* Add/Edit Employee Form */}
          {editingEmpId && (
            <form
              onSubmit={handleSaveEmployee}
              className="rounded-xl border border-indigo-500/40 bg-[#1E2330] p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#E6EAF2]">
                  {editingEmpId === 'new' ? 'New Employee' : 'Edit Employee'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingEmpId(null)}
                  className="text-xs text-[#94A0B8] hover:text-[#E6EAF2]"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[#94A0B8]">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Alex Morgan"
                    className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-3 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A0B8]">
                    Weekly Contracted Hours
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    max="80"
                    required
                    value={contractedHours}
                    onChange={(e) => setContractedHours(e.target.value)}
                    className="tabular-nums w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-3 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="mt-3">
                <label className="mb-1.5 block text-xs text-[#94A0B8]">Roles</label>
                <div className="flex flex-wrap gap-2">
                  {roles.map((r) => {
                    const active = selectedRoleIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          setSelectedRoleIds((prev) =>
                            active ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                          )
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? 'border-indigo-400 bg-indigo-500/20 text-white'
                            : 'border-[#2A3142] bg-[#0F1117] text-[#94A0B8] hover:text-[#E6EAF2]'
                        }`}
                      >
                        {r.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3">
                <label className="mb-1.5 block text-xs text-[#94A0B8]">Color Accent</label>
                <div className="flex flex-wrap gap-2">
                  {ACCENT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColorAccent(c)}
                      className={`h-6 w-6 rounded-full border-2 transition ${
                        colorAccent === c ? 'scale-110 border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingEmpId(null)}
                  className="rounded-md border border-[#2A3142] px-3 py-1.5 text-xs text-[#94A0B8] hover:bg-[#252B3B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
                >
                  Save Employee
                </button>
              </div>
            </form>
          )}

          {/* Unavailability Sub-panel */}
          {activeEmployeeForUnavail && (
            <div className="rounded-xl border border-rose-500/35 bg-[#1E2330] p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CalendarOff className="h-4 w-4 text-rose-400" />
                  <h3 className="text-sm font-semibold text-[#E6EAF2]">
                    Unavailability — {activeEmployeeForUnavail.fullName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setUnavailEmpId(null)}
                  className="text-xs text-[#94A0B8] hover:text-[#E6EAF2]"
                >
                  Done
                </button>
              </div>

              <form onSubmit={handleAddUnavailability} className="space-y-3 rounded-lg border border-[#2A3142] bg-[#0F1117] p-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setUKind('recurring')}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      uKind === 'recurring'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                    }`}
                  >
                    <Repeat className="h-3 w-3" />
                    Recurring Weekly
                  </button>
                  <button
                    type="button"
                    onClick={() => setUKind('one_off')}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      uKind === 'one_off'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                    }`}
                  >
                    <CalendarOff className="h-3 w-3" />
                    Date-Specific (One-Off)
                  </button>
                </div>

                {uKind === 'recurring' ? (
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setUWeekday(day)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          uWeekday === day
                            ? 'bg-indigo-500 text-white'
                            : 'border border-[#2A3142] bg-[#161A23] text-[#94A0B8]'
                        }`}
                      >
                        {WEEKDAY_LABELS[day]}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#94A0B8]">Start Date</label>
                      <input
                        type="date"
                        value={uStartDate}
                        onChange={(e) => {
                          setUStartDate(e.target.value);
                          if (e.target.value > uEndDate) setUEndDate(e.target.value);
                        }}
                        className="w-full rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#94A0B8]">End Date</label>
                      <input
                        type="date"
                        min={uStartDate}
                        value={uEndDate}
                        onChange={(e) => setUEndDate(e.target.value)}
                        className="w-full rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2]"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-[#E6EAF2]">
                    <input
                      type="checkbox"
                      checked={uAllDay}
                      onChange={(e) => setUAllDay(e.target.checked)}
                      className="rounded border-[#2A3142] accent-rose-500"
                    />
                    All Day
                  </label>
                  {!uAllDay && (
                    <div className="flex items-center gap-2">
                      <TimeSelect value={uStartMins} onChange={setUStartMins} max={1425} />
                      <span className="text-xs text-[#94A0B8]">to</span>
                      <TimeSelect
                        value={uEndMins}
                        onChange={setUEndMins}
                        min={uStartMins + 15}
                      />
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={uReason}
                    onChange={(e) => setUReason(e.target.value)}
                    placeholder="Optional note (e.g. Uni, Holiday, Appointment)"
                    className="flex-1 rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2] outline-none focus:border-rose-400"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1 rounded-md bg-rose-500/90 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Block
                  </button>
                </div>
              </form>

              {/* Existing Unavailability List */}
              <div className="mt-3 space-y-1.5">
                {empUnavailList.length === 0 ? (
                  <p className="py-2 text-center text-xs text-[#94A0B8]">
                    No unavailability blocks recorded for this employee.
                  </p>
                ) : (
                  empUnavailList.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between rounded-lg border border-[#2A3142] bg-[#161A23] px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase text-rose-300">
                          {rule.kind === 'recurring' ? 'Weekly' : 'One-Off'}
                        </span>
                        <span className="font-medium text-[#E6EAF2]">
                          {rule.kind === 'recurring'
                            ? `Every ${WEEKDAY_FULL_LABELS[rule.weekday]}`
                            : rule.startDate === rule.endDate
                              ? rule.startDate
                              : `${rule.startDate} → ${rule.endDate}`}
                        </span>
                        <span className="tabular-nums text-[#94A0B8]">
                          {rule.allDay
                            ? 'All Day'
                            : `${formatTime(rule.startMinutes ?? 0)}–${formatTime(rule.endMinutes ?? 1440)}`}
                        </span>
                        {rule.reason && (
                          <span className="text-[#94A0B8]">• {rule.reason}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteUnavailability(rule.id)}
                        className="rounded p-1 text-[#94A0B8] hover:bg-rose-500/15 hover:text-rose-400"
                        title="Remove block"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Employee List */}
          <div className="space-y-2">
            {employees.map((emp) => {
              const empRoles = roles.filter((r) => emp.roleIds.includes(r.id));
              const unavailCount = unavailability.filter(
                (u) => u.employeeId === emp.id
              ).length;

              return (
                <div
                  key={emp.id}
                  className={`flex items-center justify-between rounded-xl border border-[#2A3142] bg-[#1E2330] px-4 py-3 ${
                    emp.archived ? 'opacity-55' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: emp.colorAccent }}
                      />
                      <span className="truncate text-sm font-medium text-[#E6EAF2]">
                        {emp.fullName}
                      </span>
                      <span className="tabular-nums rounded bg-[#0F1117] px-2 py-0.5 text-xs text-[#94A0B8]">
                        {emp.contractedHoursPerWeek}h / wk
                      </span>
                      {emp.archived && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                          Archived
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {empRoles.map((r) => (
                        <RoleBadge key={r.id} role={r} compact />
                      ))}
                      {unavailCount > 0 && (
                        <span className="text-[11px] text-rose-300/90">
                          • {unavailCount} blocked {unavailCount === 1 ? 'window' : 'windows'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="ml-3 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setUnavailEmpId(emp.id);
                        setEditingEmpId(null);
                      }}
                      className="flex items-center gap-1 rounded-md border border-[#2A3142] bg-[#161A23] px-2 py-1 text-xs text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10"
                      title="Manage unavailability"
                    >
                      <CalendarOff className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Unavailability</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditEmployee(emp)}
                      className="rounded-md p-1.5 text-[#94A0B8] hover:bg-[#252B3B] hover:text-[#E6EAF2]"
                      title="Edit employee"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleArchiveEmployee(emp.id)}
                      className="rounded-md p-1.5 text-[#94A0B8] hover:bg-[#252B3B] hover:text-amber-300"
                      title={emp.archived ? 'Restore employee' : 'Archive employee'}
                    >
                      {emp.archived ? (
                        <ArchiveRestore className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'roles' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newRoleName.trim()) return;
              addRole({ name: newRoleName.trim(), color: newRoleColor });
              setNewRoleName('');
            }}
            className="rounded-xl border border-[#2A3142] bg-[#1E2330] p-4"
          >
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#94A0B8]">
              Create Custom Role
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="e.g. Barista, Shift Lead, Kitchen"
                className="flex-1 rounded-md border border-[#2A3142] bg-[#0F1117] px-3 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-md bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Role
              </button>
            </div>
            <div className="mt-2.5 flex gap-2">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewRoleColor(c)}
                  className={`h-5 w-5 rounded-full border-2 ${
                    newRoleColor === c ? 'scale-110 border-white' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </form>

          <div className="space-y-2">
            {roles.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-xl border border-[#2A3142] bg-[#1E2330] px-4 py-3"
              >
                {editingRoleId === r.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editingRoleName.trim()) {
                        updateRole(r.id, { name: editingRoleName.trim() });
                      }
                      setEditingRoleId(null);
                    }}
                    className="flex flex-1 items-center gap-2"
                  >
                    <input
                      type="text"
                      value={editingRoleName}
                      onChange={(e) => setEditingRoleName(e.target.value)}
                      className="flex-1 rounded border border-indigo-400 bg-[#0F1117] px-2 py-1 text-sm text-[#E6EAF2]"
                    />
                    <button
                      type="submit"
                      className="rounded bg-indigo-500 px-2.5 py-1 text-xs text-white"
                    >
                      Save
                    </button>
                  </form>
                ) : (
                  <>
                    <RoleBadge role={r} />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRoleId(r.id);
                          setEditingRoleName(r.name);
                        }}
                        className="rounded p-1.5 text-[#94A0B8] hover:bg-[#252B3B] hover:text-[#E6EAF2]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRole(r.id)}
                        className="rounded p-1.5 text-[#94A0B8] hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  );
}
