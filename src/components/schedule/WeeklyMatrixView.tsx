import React, { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  AlertTriangle,
  CalendarOff,
  CheckCircle2,
  Coffee,
  Copy,
  Plus,
  UserSearch,
} from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import {
  WEEKDAY_LABELS,
  type DayCoverageReport,
  type Employee,
  type ISODate,
  type ResolvedUnavailabilityBlock,
  type Role,
  type Shift,
} from '../../types/schedule';
import {
  formatDayHeaderDate,
  formatDuration,
  formatTime,
  getShiftDurationMinutes,
  getWeekDates,
  getWeekdayFromISO,
  isTodayISO,
  qualifiesForBreak,
} from '../../engine/time';
import {
  resolveUnavailabilityForDate,
  validateShiftPlacement,
} from '../../engine/conflicts';
import { computeEmployeeWeekHours, computeWeeklySummary } from '../../engine/hours';
import { evaluateWeekCoverage } from '../../engine/coverage';
import { RoleBadge } from '../ui/Primitives';
import type { ShiftModalInitial } from '../modals/ShiftModal';
import type { PendingDropOverride } from '../modals/ConflictOverrideModal';

interface WeeklyMatrixViewProps {
  onOpenShiftModal: (initial: ShiftModalInitial) => void;
  onOpenWhosAvailable: (date: ISODate) => void;
  onOpenEmployeeUnavail: (employeeId: string) => void;
  onRequestDropOverride: (pending: PendingDropOverride) => void;
  onJumpToDayTimeline: (date: ISODate) => void;
}

function ShiftCardContent({
  shift,
  accentColor,
  isDuplicateBadge = false,
  onQuickDuplicate,
  onClick,
}: {
  shift: Shift;
  accentColor: string;
  isDuplicateBadge?: boolean;
  onQuickDuplicate?: (e: React.MouseEvent) => void;
  onClick?: (e: React.MouseEvent) => void;
}) {
  const duration = getShiftDurationMinutes(shift);
  const hasBreak = qualifiesForBreak(shift);
  const hasOverride = Boolean(shift.overrideConflict);

  return (
    <div
      onClick={onClick}
      className={`group relative rounded-lg border bg-[#1E2330] px-2.5 py-2 text-left transition hover:border-indigo-400/60 hover:bg-[#242A3A] ${
        hasOverride ? 'border-amber-500/55' : 'border-[#2A3142]'
      }`}
      style={{ borderLeftWidth: '3px', borderLeftColor: accentColor }}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="tabular-nums text-xs font-semibold text-[#E6EAF2]">
          {formatTime(shift.startMinutes)}–{formatTime(shift.endMinutes)}
        </span>
        <div className="flex items-center gap-1">
          {hasOverride && (
            <span
              title={`Manager Override: ${shift.overrideConflict?.reasons.join('; ')}`}
              className="text-amber-400"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
            </span>
          )}
          {onQuickDuplicate && (
            <button
              type="button"
              onClick={onQuickDuplicate}
              title="Duplicate shift (or Alt+Drag)"
              className="hidden rounded p-0.5 text-[#94A0B8] hover:bg-[#161A23] hover:text-indigo-300 group-hover:inline-flex"
            >
              <Copy className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
        <span className="tabular-nums text-[11px] text-[#94A0B8]">
          {formatDuration(duration)}
        </span>
        {hasBreak && (
          <span
            title="Non-deducting 20-minute compliance break (> 6h shift)"
            className="inline-flex items-center gap-1 rounded bg-teal-500/12 px-1.5 py-0.5 text-[10px] font-medium text-teal-300"
          >
            <Coffee className="h-2.5 w-2.5" />
            20m break
          </span>
        )}
      </div>

      {shift.notes && (
        <p className="mt-1 truncate text-[10px] text-[#94A0B8]">{shift.notes}</p>
      )}

      {isDuplicateBadge && (
        <span className="absolute -right-2 -top-2 rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
          + Copy
        </span>
      )}
    </div>
  );
}

function DraggableShiftCard({
  shift,
  accentColor,
  onEdit,
  onQuickDuplicate,
}: {
  shift: Shift;
  accentColor: string;
  onEdit: () => void;
  onQuickDuplicate: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: shift.id,
    data: { shift },
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`cursor-grab active:cursor-grabbing ${isDragging ? 'opacity-30' : ''}`}
    >
      <ShiftCardContent
        shift={shift}
        accentColor={accentColor}
        onClick={(e) => {
          e.stopPropagation();
          onEdit();
        }}
        onQuickDuplicate={(e) => {
          e.stopPropagation();
          onQuickDuplicate();
        }}
      />
    </div>
  );
}

function MatrixCell({
  employee,
  date,
  cellShifts,
  unavailBlocks,
  isClosed,
  dragStatus,
  dragTooltip,
  onAddShift,
  onEditShift,
  onQuickDuplicate,
  onOpenWhosAvailable,
}: {
  employee: Employee;
  date: ISODate;
  cellShifts: Shift[];
  unavailBlocks: ResolvedUnavailabilityBlock[];
  isClosed: boolean;
  dragStatus: 'idle' | 'valid' | 'conflict' | 'blocked';
  dragTooltip?: string;
  onAddShift: () => void;
  onEditShift: (sh: Shift) => void;
  onQuickDuplicate: (sh: Shift) => void;
  onOpenWhosAvailable: () => void;
}) {
  const droppableId = `${employee.id}::${date}`;
  const { setNodeRef } = useDroppable({
    id: droppableId,
    data: { employeeId: employee.id, date },
  });

  let ringClass = '';
  if (dragStatus === 'valid') {
    ringClass = 'ring-2 ring-inset ring-emerald-400/75 bg-emerald-500/8';
  } else if (dragStatus === 'conflict') {
    ringClass = 'ring-2 ring-inset ring-amber-400/80 bg-amber-500/10';
  } else if (dragStatus === 'blocked') {
    ringClass = 'ring-2 ring-inset ring-rose-500/85 bg-rose-500/12';
  }

  return (
    <td
      ref={setNodeRef}
      onClick={() => {
        if (cellShifts.length === 0) onAddShift();
      }}
      className={`group/cell relative min-h-[84px] border-b border-r border-[#2A3142] p-1.5 align-top transition ${
        isClosed ? 'bg-[#0F1117]/75' : 'bg-[#161A23]/40 hover:bg-[#1E2330]/45'
      } ${ringClass}`}
    >
      {/* Live Drag Validation Tooltip */}
      {dragTooltip && dragStatus !== 'idle' && (
        <div
          className={`pointer-events-none absolute -top-7 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-medium shadow-lg ${
            dragStatus === 'blocked'
              ? 'bg-rose-500 text-white'
              : 'bg-amber-400 text-[#0F1117]'
          }`}
        >
          {dragTooltip}
        </div>
      )}

      <div className="flex min-h-[72px] flex-col gap-1.5">
        {/* Hatched Unavailability Zones */}
        {unavailBlocks.map((block) => {
          const timeText = block.allDay
            ? 'All Day'
            : `${formatTime(block.startMinutes)}–${formatTime(block.endMinutes)}`;
          const tip = `Unavailable ${timeText}${block.reason ? ` • ${block.reason}` : ''}`;
          return (
            <div
              key={block.ruleId}
              title={tip}
              className="unavail-hatch flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[10px] text-rose-200/90"
            >
              <span className="truncate font-medium">
                {block.allDay ? 'Unavailable' : timeText}
                {block.reason ? ` · ${block.reason}` : ''}
              </span>
              <CalendarOff className="h-3 w-3 shrink-0 text-rose-400/80" />
            </div>
          );
        })}

        {/* Shifts (supports multiple split shifts stacked cleanly) */}
        {cellShifts.map((sh) => (
          <DraggableShiftCard
            key={sh.id}
            shift={sh}
            accentColor={employee.colorAccent}
            onEdit={() => onEditShift(sh)}
            onQuickDuplicate={() => onQuickDuplicate(sh)}
          />
        ))}

        {/* Quick Cell Actions on Hover */}
        <div
          className={`mt-auto flex items-center justify-between gap-1 pt-0.5 opacity-0 transition group-hover/cell:opacity-100 ${
            cellShifts.length === 0 ? 'justify-center' : ''
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddShift();
            }}
            className="flex items-center gap-0.5 rounded bg-[#1E2330] px-1.5 py-0.5 text-[10px] font-medium text-[#94A0B8] hover:bg-indigo-500/20 hover:text-indigo-300"
          >
            <Plus className="h-3 w-3" />
            {cellShifts.length === 0 ? 'Add' : 'Split'}
          </button>
          {cellShifts.length === 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenWhosAvailable();
              }}
              title="Who's available for this day?"
              className="flex items-center gap-0.5 rounded bg-[#1E2330] px-1.5 py-0.5 text-[10px] text-[#94A0B8] hover:bg-emerald-500/15 hover:text-emerald-300"
            >
              <UserSearch className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </td>
  );
}

export function WeeklyMatrixView({
  onOpenShiftModal,
  onOpenWhosAvailable,
  onOpenEmployeeUnavail,
  onRequestDropOverride,
  onJumpToDayTimeline,
}: WeeklyMatrixViewProps) {
  const {
    weekStart,
    employees,
    roles,
    operatingHours,
    coverageRules,
    unavailability,
    shifts,
    roleFilterId,
    groupByRole,
    showArchived,
    addShift,
    updateShift,
  } = useScheduleStore();

  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);
  const weekDateSet = useMemo(() => new Set(weekDates), [weekDates]);
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  // Visible employees (include archived employees if showArchived OR if they have shifts this week)
  const visibleEmployees = useMemo(() => {
    const empWithShiftsThisWeek = new Set(
      shifts.filter((s) => weekDateSet.has(s.date)).map((s) => s.employeeId)
    );
    return employees.filter((e) => {
      if (e.archived && !showArchived && !empWithShiftsThisWeek.has(e.id)) {
        return false;
      }
      if (roleFilterId !== 'all' && !e.roleIds.includes(roleFilterId)) {
        return false;
      }
      return true;
    });
  }, [employees, shifts, weekDateSet, showArchived, roleFilterId]);

  const employeeGroups = useMemo(() => {
    if (!groupByRole) {
      return [{ label: null as string | null, items: visibleEmployees }];
    }
    const groups: { label: string | null; items: Employee[] }[] = [];
    const placed = new Set<string>();
    for (const role of [...roles].sort((a, b) => a.sortOrder - b.sortOrder)) {
      const members = visibleEmployees.filter(
        (e) => !placed.has(e.id) && e.roleIds.includes(role.id)
      );
      if (members.length > 0) {
        members.forEach((m) => placed.add(m.id));
        groups.push({ label: role.name, items: members });
      }
    }
    const remaining = visibleEmployees.filter((e) => !placed.has(e.id));
    if (remaining.length > 0) {
      groups.push({ label: 'Unassigned Role', items: remaining });
    }
    return groups;
  }, [groupByRole, visibleEmployees, roles]);

  const weekCoverage = useMemo(
    () =>
      evaluateWeekCoverage(weekDates, {
        employees,
        roles,
        operatingHours,
        coverageRules,
        shifts,
      }),
    [weekDates, employees, roles, operatingHours, coverageRules, shifts]
  );

  const summary = useMemo(
    () => computeWeeklySummary(employees, weekDates, shifts),
    [employees, weekDates, shifts]
  );

  // Drag-and-drop state
  const [activeShift, setActiveShift] = useState<Shift | null>(null);
  const [overCellId, setOverCellId] = useState<string | null>(null);
  const [altPressed, setAltPressed] = useState(false);
  const [openAlertDay, setOpenAlertDay] = useState<ISODate | null>(null);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(false);
    };
    const onBlur = () => setAltPressed(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const sh = event.active.data.current?.shift as Shift | undefined;
    if (sh) setActiveShift(sh);
  };

  const handleDragOver = (event: DragOverEvent) => {
    setOverCellId(event.over ? String(event.over.id) : null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const dragged = activeShift;
    const isDuplicate = altPressed;
    setActiveShift(null);
    setOverCellId(null);

    if (!dragged || !event.over) return;
    const targetData = event.over.data.current as
      | { employeeId: string; date: ISODate }
      | undefined;
    if (!targetData) return;

    const { employeeId: targetEmpId, date: targetDate } = targetData;
    if (
      !isDuplicate &&
      dragged.employeeId === targetEmpId &&
      dragged.date === targetDate
    ) {
      return;
    }

    const validation = validateShiftPlacement(
      {
        employeeId: targetEmpId,
        date: targetDate,
        startMinutes: dragged.startMinutes,
        endMinutes: dragged.endMinutes,
      },
      { operatingHours, unavailability, shifts },
      isDuplicate ? undefined : dragged.id
    );

    if (validation.hardBlocked) return;

    const applyMoveOrCopy = (withOverride: boolean) => {
      const overrideConflict = withOverride
        ? {
            acknowledgedAt: new Date().toISOString(),
            reasons: validation.conflicts.map((c) => c.message),
          }
        : undefined;

      if (isDuplicate) {
        addShift({
          employeeId: targetEmpId,
          date: targetDate,
          startMinutes: dragged.startMinutes,
          endMinutes: dragged.endMinutes,
          notes: dragged.notes,
          overrideConflict,
        });
      } else {
        updateShift(dragged.id, {
          employeeId: targetEmpId,
          date: targetDate,
          overrideConflict,
        });
      }
    };

    if (!validation.valid) {
      const targetEmp = employees.find((e) => e.id === targetEmpId);
      onRequestDropOverride({
        title: isDuplicate ? 'Duplicate Shift Conflict' : 'Move Shift Conflict',
        description: `${targetEmp?.fullName ?? 'Staff'} • ${formatTime(dragged.startMinutes)}–${formatTime(dragged.endMinutes)}`,
        conflicts: validation.conflicts,
        onConfirm: () => applyMoveOrCopy(true),
      });
      return;
    }

    applyMoveOrCopy(false);
  };

  const getHoverValidation = (empId: string, date: ISODate) => {
    if (!activeShift || overCellId !== `${empId}::${date}`) {
      return { status: 'idle' as const, tooltip: undefined };
    }
    const validation = validateShiftPlacement(
      {
        employeeId: empId,
        date,
        startMinutes: activeShift.startMinutes,
        endMinutes: activeShift.endMinutes,
      },
      { operatingHours, unavailability, shifts },
      altPressed ? undefined : activeShift.id
    );
    if (validation.valid) return { status: 'valid' as const, tooltip: undefined };
    if (validation.hardBlocked) {
      return {
        status: 'blocked' as const,
        tooltip: validation.conflicts[0]?.message ?? 'Overlaps existing shift',
      };
    }
    return {
      status: 'conflict' as const,
      tooltip: validation.conflicts[0]?.message ?? 'Conflict (override required)',
    };
  };

  const activeShiftEmp = activeShift
    ? employees.find((e) => e.id === activeShift.employeeId)
    : null;

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex-1 overflow-auto">
          <table className="w-full min-w-[980px] border-collapse">
            <thead className="sticky top-0 z-20 bg-[#161A23]">
              <tr>
                <th className="w-[240px] border-b border-r border-[#2A3142] px-4 py-3 text-left">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#94A0B8]">
                    Team Member
                  </div>
                  <div className="mt-0.5 text-[11px] font-normal text-[#64748B]">
                    Drag to move • Hold Alt to duplicate
                  </div>
                </th>

                {weekDates.map((date) => {
                  const weekday = getWeekdayFromISO(date);
                  const report: DayCoverageReport = weekCoverage[date];
                  const today = isTodayISO(date);
                  const errorCount = report.violations.filter(
                    (v) => v.severity === 'error'
                  ).length;
                  const warnCount = report.violations.length - errorCount;

                  return (
                    <th
                      key={date}
                      className={`relative border-b border-r border-[#2A3142] px-2.5 py-2.5 text-left align-top ${
                        today ? 'bg-indigo-500/8' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => onJumpToDayTimeline(date)}
                          title="Open in Daily Timeline View"
                          className="group text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-sm font-semibold group-hover:text-indigo-300 ${
                                today ? 'text-indigo-300' : 'text-[#E6EAF2]'
                              }`}
                            >
                              {WEEKDAY_LABELS[weekday]}
                            </span>
                            <span className="text-xs font-normal text-[#94A0B8]">
                              {formatDayHeaderDate(date)}
                            </span>
                          </div>
                          <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-1 text-[11px] font-normal text-[#94A0B8]">
                            {report.hours.isClosed ? (
                              <span className="text-rose-400">Closed</span>
                            ) : (
                              <span className="whitespace-nowrap">
                                {formatTime(report.hours.openMinutes)}–
                                {formatTime(report.hours.closeMinutes)}
                              </span>
                            )}
                            {report.isOverride && (
                              <span className="rounded bg-indigo-500/20 px-1 text-[9px] font-medium text-indigo-300">
                                Custom
                              </span>
                            )}
                          </div>
                        </button>

                        {/* Coverage Status Pill */}
                        {!report.hours.isClosed && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenAlertDay((prev) => (prev === date ? null : date))
                            }
                            className={`flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium transition ${
                              report.violations.length === 0
                                ? 'bg-emerald-500/12 text-emerald-300'
                                : errorCount > 0
                                  ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                                  : 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                            }`}
                            title={
                              report.violations.length === 0
                                ? 'All coverage rules met'
                                : `${report.violations.length} coverage alert(s) — click to inspect`
                            }
                          >
                            {report.violations.length === 0 ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <>
                                <AlertTriangle className="h-3 w-3" />
                                <span>{errorCount + warnCount}</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {/* Inline Coverage Alert Popover */}
                      {openAlertDay === date && report.violations.length > 0 && (
                        <div className="absolute right-2 top-14 z-40 w-64 rounded-xl border border-[#2A3142] bg-[#1E2330] p-3 text-left shadow-2xl">
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                              Coverage Alerts
                            </span>
                            <button
                              type="button"
                              onClick={() => setOpenAlertDay(null)}
                              className="text-[11px] text-[#94A0B8] hover:text-white"
                            >
                              Close
                            </button>
                          </div>
                          <ul className="space-y-1.5 text-[11px]">
                            {report.violations.map((v) => (
                              <li
                                key={v.id}
                                className={`rounded-md px-2 py-1 ${
                                  v.severity === 'error'
                                    ? 'bg-rose-500/15 text-rose-200'
                                    : 'bg-amber-500/15 text-amber-200'
                                }`}
                              >
                                {v.message}
                              </li>
                            ))}
                          </ul>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenAlertDay(null);
                              onJumpToDayTimeline(date);
                            }}
                            className="mt-2.5 w-full rounded-md bg-indigo-500/20 py-1 text-center text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/30"
                          >
                            Inspect in Daily Timeline →
                          </button>
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {employeeGroups.map((group, gi) => (
                <React.Fragment key={group.label ?? `group-${gi}`}>
                  {group.label && (
                    <tr className="bg-[#0F1117]">
                      <td
                        colSpan={8}
                        className="border-b border-[#2A3142] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#94A0B8]"
                      >
                        {group.label}
                      </td>
                    </tr>
                  )}

                  {group.items.map((emp) => {
                    const hrs = computeEmployeeWeekHours(emp, weekDates, shifts);
                    const empRoles: Role[] = emp.roleIds
                      .map((id) => roleMap.get(id))
                      .filter((r): r is Role => Boolean(r));

                    const barColor =
                      hrs.status === 'exact'
                        ? 'bg-emerald-400'
                        : hrs.status === 'over'
                          ? 'bg-rose-400'
                          : 'bg-sky-400';

                    const badgeColor =
                      hrs.status === 'exact'
                        ? 'text-emerald-300 bg-emerald-500/12 border-emerald-500/30'
                        : hrs.status === 'over'
                          ? 'text-rose-300 bg-rose-500/12 border-rose-500/30'
                          : 'text-sky-300 bg-sky-500/12 border-sky-500/30';

                    return (
                      <tr key={emp.id} className="group/row">
                        {/* Employee Sidebar Cell */}
                        <td className="border-b border-r border-[#2A3142] bg-[#161A23]/80 px-3.5 py-2.5 align-top">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: emp.colorAccent }}
                                />
                                <button
                                  type="button"
                                  onClick={() => onOpenEmployeeUnavail(emp.id)}
                                  className="truncate text-left text-sm font-medium text-[#E6EAF2] hover:text-indigo-300"
                                  title="Manage staff & unavailability"
                                >
                                  {emp.fullName}
                                </button>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {empRoles.map((r) => (
                                  <RoleBadge key={r.id} role={r} compact />
                                ))}
                                {emp.archived && (
                                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                                    Archived
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Live Contracted Hours Badge & Slim Progress Bar */}
                          <div className="mt-2.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span
                                className={`tabular-nums rounded border px-1.5 py-0.5 font-medium ${badgeColor}`}
                              >
                                {formatDuration(hrs.assignedMinutes)} /{' '}
                                {formatDuration(hrs.contractedMinutes)}
                              </span>
                              {hrs.status === 'over' && (
                                <span className="tabular-nums font-semibold text-rose-400">
                                  +{formatDuration(hrs.deltaMinutes)}
                                </span>
                              )}
                              {hrs.status === 'exact' && (
                                <span className="text-[10px] text-emerald-400">
                                  Exact
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0F1117]">
                              <div
                                className={`h-full rounded-full transition-all ${barColor}`}
                                style={{ width: `${hrs.progressPct}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {/* 7 Day Cells */}
                        {weekDates.map((date) => {
                          const cellShifts = shifts
                            .filter((s) => s.employeeId === emp.id && s.date === date)
                            .sort((a, b) => a.startMinutes - b.startMinutes);
                          const unavailBlocks = resolveUnavailabilityForDate(
                            emp.id,
                            date,
                            unavailability
                          );
                          const hover = getHoverValidation(emp.id, date);

                          return (
                            <MatrixCell
                              key={date}
                              employee={emp}
                              date={date}
                              cellShifts={cellShifts}
                              unavailBlocks={unavailBlocks}
                              isClosed={weekCoverage[date].hours.isClosed}
                              dragStatus={hover.status}
                              dragTooltip={hover.tooltip}
                              onAddShift={() =>
                                onOpenShiftModal({ employeeId: emp.id, date })
                              }
                              onEditShift={(sh) => onOpenShiftModal({ shift: sh })}
                              onQuickDuplicate={(sh) => {
                                // Open shift modal prefilled for easy duplication
                                onOpenShiftModal({
                                  employeeId: sh.employeeId,
                                  date: sh.date,
                                  startMinutes: sh.startMinutes,
                                  endMinutes: sh.endMinutes,
                                });
                              }}
                              onOpenWhosAvailable={() => onOpenWhosAvailable(date)}
                            />
                          );
                        })}
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}

              {visibleEmployees.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-16 text-center text-sm text-[#94A0B8]"
                  >
                    No employees match the current filter. Add staff or reset the role filter to begin scheduling.
                  </td>
                </tr>
              )}
            </tbody>

            {/* Daily Totals Footer */}
            <tfoot className="sticky bottom-0 z-10 bg-[#161A23]">
              <tr>
                <td className="border-r border-t border-[#2A3142] px-4 py-2.5 text-xs font-semibold text-[#94A0B8]">
                  Daily Scheduled Hours
                </td>
                {weekDates.map((date) => (
                  <td
                    key={date}
                    className="tabular-nums border-r border-t border-[#2A3142] px-3 py-2.5 text-xs font-semibold text-[#E6EAF2]"
                  >
                    {formatDuration(summary.dailyTotals[date] ?? 0)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Floating Drag Overlay */}
      <DragOverlay dropAnimation={null}>
        {activeShift && (
          <div className="w-[155px] opacity-95 shadow-2xl">
            <ShiftCardContent
              shift={activeShift}
              accentColor={activeShiftEmp?.colorAccent ?? '#818CF8'}
              isDuplicateBadge={altPressed}
            />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
