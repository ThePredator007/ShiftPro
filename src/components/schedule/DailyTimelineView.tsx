import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coffee,
  UserSearch,
} from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import {
  WEEKDAY_LABELS,
  type ISODate,
  type MinutesFromMidnight,
  type Shift,
} from '../../types/schedule';
import {
  formatDayHeaderDate,
  formatDuration,
  formatTime,
  getShiftDurationMinutes,
  getWeekDates,
  getWeekdayFromISO,
  MIN_SHIFT_DURATION_MINUTES,
  qualifiesForBreak,
  snapTo15,
} from '../../engine/time';
import {
  resolveUnavailabilityForDate,
  validateShiftPlacement,
} from '../../engine/conflicts';
import { evaluateDayCoverage, evaluateWeekCoverage } from '../../engine/coverage';
import { RoleBadge } from '../ui/Primitives';
import type { ShiftModalInitial } from '../modals/ShiftModal';
import type { PendingDropOverride } from '../modals/ConflictOverrideModal';

interface DailyTimelineViewProps {
  onOpenShiftModal: (initial: ShiftModalInitial) => void;
  onOpenWhosAvailable: (
    date: ISODate,
    start?: MinutesFromMidnight,
    end?: MinutesFromMidnight
  ) => void;
  onRequestDropOverride: (pending: PendingDropOverride) => void;
}

interface ActivePointerDrag {
  shift: Shift;
  mode: 'move' | 'resize-left' | 'resize-right';
  originClientX: number;
  trackWidthPx: number;
  previewStart: MinutesFromMidnight;
  previewEnd: MinutesFromMidnight;
  moved: boolean;
}

export function DailyTimelineView({
  onOpenShiftModal,
  onOpenWhosAvailable,
  onRequestDropOverride,
}: DailyTimelineViewProps) {
  const {
    weekStart,
    selectedDate,
    setSelectedDate,
    employees,
    roles,
    operatingHours,
    coverageRules,
    unavailability,
    shifts,
    roleFilterId,
    showArchived,
    updateShift,
  } = useScheduleStore();

  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);
  const activeDate = weekDates.includes(selectedDate) ? selectedDate : weekDates[0];
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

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

  const dayReport = useMemo(
    () =>
      evaluateDayCoverage(activeDate, {
        employees,
        roles,
        operatingHours,
        coverageRules,
        shifts,
      }),
    [activeDate, employees, roles, operatingHours, coverageRules, shifts]
  );

  const dayShifts = useMemo(
    () => shifts.filter((s) => s.date === activeDate),
    [shifts, activeDate]
  );

  // Compute visible timeline bounds (defaults to operating hours, expands if any shift goes outside)
  const { timelineStart, timelineEnd, totalMinutes, slotCount } = useMemo(() => {
    let start = dayReport.hours.isClosed ? 390 : dayReport.hours.openMinutes;
    let end = dayReport.hours.isClosed ? 1110 : dayReport.hours.closeMinutes;

    for (const sh of dayShifts) {
      if (sh.startMinutes < start) start = sh.startMinutes;
      if (sh.endMinutes > end) end = sh.endMinutes;
    }
    const total = Math.max(60, end - start);
    return {
      timelineStart: start,
      timelineEnd: end,
      totalMinutes: total,
      slotCount: Math.ceil(total / 15),
    };
  }, [dayReport.hours, dayShifts]);

  const visibleEmployees = useMemo(() => {
    const workingIds = new Set(dayShifts.map((s) => s.employeeId));
    return employees.filter((e) => {
      if (e.archived && !showArchived && !workingIds.has(e.id)) return false;
      if (roleFilterId !== 'all' && !e.roleIds.includes(roleFilterId)) return false;
      return true;
    });
  }, [employees, dayShifts, showArchived, roleFilterId]);

  const [dragState, setDragState] = useState<ActivePointerDrag | null>(null);
  const trackRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const toPct = (mins: MinutesFromMidnight) =>
    ((mins - timelineStart) / totalMinutes) * 100;

  const startPointerDrag = (
    e: React.PointerEvent,
    shift: Shift,
    mode: ActivePointerDrag['mode']
  ) => {
    e.stopPropagation();
    const trackEl = trackRefs.current[shift.employeeId];
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    setDragState({
      shift,
      mode,
      originClientX: e.clientX,
      trackWidthPx: rect.width,
      previewStart: shift.startMinutes,
      previewEnd: shift.endMinutes,
      moved: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.originClientX;
    if (Math.abs(dx) < 3 && !dragState.moved) return;

    const deltaMins = snapTo15((dx / dragState.trackWidthPx) * totalMinutes);
    let nextStart = dragState.shift.startMinutes;
    let nextEnd = dragState.shift.endMinutes;
    const origDur = dragState.shift.endMinutes - dragState.shift.startMinutes;

    if (dragState.mode === 'move') {
      nextStart = Math.max(
        0,
        Math.min(1440 - origDur, dragState.shift.startMinutes + deltaMins)
      );
      nextEnd = nextStart + origDur;
    } else if (dragState.mode === 'resize-left') {
      nextStart = Math.max(
        0,
        Math.min(
          dragState.shift.endMinutes - MIN_SHIFT_DURATION_MINUTES,
          dragState.shift.startMinutes + deltaMins
        )
      );
    } else if (dragState.mode === 'resize-right') {
      nextEnd = Math.min(
        1440,
        Math.max(
          dragState.shift.startMinutes + MIN_SHIFT_DURATION_MINUTES,
          dragState.shift.endMinutes + deltaMins
        )
      );
    }

    setDragState((prev) =>
      prev
        ? { ...prev, previewStart: nextStart, previewEnd: nextEnd, moved: true }
        : null
    );
  };

  const handlePointerUp = () => {
    if (!dragState) return;
    const current = dragState;
    setDragState(null);

    if (!current.moved) {
      onOpenShiftModal({ shift: current.shift });
      return;
    }

    if (
      current.previewStart === current.shift.startMinutes &&
      current.previewEnd === current.shift.endMinutes
    ) {
      return;
    }

    const validation = validateShiftPlacement(
      {
        employeeId: current.shift.employeeId,
        date: current.shift.date,
        startMinutes: current.previewStart,
        endMinutes: current.previewEnd,
      },
      { operatingHours, unavailability, shifts },
      current.shift.id
    );

    if (validation.hardBlocked) return;

    if (!validation.valid) {
      const emp = employees.find((e) => e.id === current.shift.employeeId);
      onRequestDropOverride({
        title: 'Timeline Adjustment Conflict',
        description: `${emp?.fullName ?? 'Staff'} • ${formatTime(current.previewStart)}–${formatTime(current.previewEnd)}`,
        conflicts: validation.conflicts,
        onConfirm: () => {
          updateShift(current.shift.id, {
            startMinutes: current.previewStart,
            endMinutes: current.previewEnd,
            overrideConflict: {
              acknowledgedAt: new Date().toISOString(),
              reasons: validation.conflicts.map((c) => c.message),
            },
          });
        },
      });
      return;
    }

    updateShift(current.shift.id, {
      startMinutes: current.previewStart,
      endMinutes: current.previewEnd,
      overrideConflict: undefined,
    });
  };

  // Build 15-min slots for the bottom coverage strip
  const timelineSlots = useMemo(() => {
    const map = new Map(dayReport.slots.map((s) => [s.slotStart, s]));
    const arr = [];
    for (let t = timelineStart; t < timelineEnd; t += 15) {
      arr.push({
        slotStart: t,
        slotEnd: t + 15,
        snapshot: map.get(t),
      });
    }
    return arr;
  }, [dayReport.slots, timelineStart, timelineEnd]);

  // Hour labels for header (avoid crowding start/end boundaries)
  const timeTicks = useMemo(() => {
    const ticks: { mins: number; isHour: boolean; align: 'left' | 'center' | 'right' }[] = [];
    for (let t = timelineStart; t <= timelineEnd; t += 15) {
      const isStart = t === timelineStart;
      const isEnd = t === timelineEnd;
      const isHour = t % 60 === 0;
      if (isStart) {
        ticks.push({ mins: t, isHour, align: 'left' });
      } else if (isEnd) {
        ticks.push({ mins: t, isHour, align: 'right' });
      } else if (isHour && t - timelineStart >= 45 && timelineEnd - t >= 45) {
        ticks.push({ mins: t, isHour: true, align: 'center' });
      }
    }
    return ticks;
  }, [timelineStart, timelineEnd]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Day Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A3142] bg-[#161A23] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {weekDates.map((d) => {
            const wd = getWeekdayFromISO(d);
            const rep = weekCoverage[d];
            const active = d === activeDate;
            const hasAlerts = rep.violations.length > 0;

            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(d)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-indigo-400 bg-indigo-500/20 text-white'
                    : 'border-[#2A3142] bg-[#0F1117] text-[#94A0B8] hover:text-[#E6EAF2]'
                }`}
              >
                <span>{WEEKDAY_LABELS[wd]}</span>
                <span className="text-[11px] opacity-80">
                  {formatDayHeaderDate(d)}
                </span>
                {!rep.hours.isClosed && hasAlerts && (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="tabular-nums text-[#94A0B8]">
            Store:{' '}
            <strong className="text-[#E6EAF2]">
              {dayReport.hours.isClosed
                ? 'Closed'
                : `${formatTime(dayReport.hours.openMinutes)}–${formatTime(dayReport.hours.closeMinutes)}`}
            </strong>
            {dayReport.isOverride && (
              <span className="ml-1.5 rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                Custom Override
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={() => onOpenWhosAvailable(activeDate)}
            className="flex items-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#1E2330] px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:border-emerald-500/40"
          >
            <UserSearch className="h-3.5 w-3.5" />
            Who's Available?
          </button>
        </div>
      </div>

      {/* Active Day Coverage Alerts Banner */}
      {dayReport.violations.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#2A3142] bg-amber-500/8 px-4 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Coverage Alerts:
          </span>
          {dayReport.violations.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() =>
                onOpenWhosAvailable(activeDate, v.startMinutes, v.endMinutes)
              }
              title="Click to find available staff for this gap"
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition hover:brightness-110 ${
                v.severity === 'error'
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-500/35'
                  : 'bg-amber-500/18 text-amber-200 border border-amber-500/35'
              }`}
            >
              {v.message}
            </button>
          ))}
        </div>
      ) : (
        !dayReport.hours.isClosed && (
          <div className="flex items-center gap-2 border-b border-[#2A3142] bg-emerald-500/8 px-4 py-1.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>
              Full coverage achieved ({formatTime(dayReport.hours.openMinutes)}–
              {formatTime(dayReport.hours.closeMinutes)}) • All active rules met.
            </span>
          </div>
        )
      )}

      {/* Horizontal Gantt Canvas */}
      <div className="flex-1 overflow-auto p-4">
        <div className="min-w-[920px] overflow-hidden rounded-xl border border-[#2A3142] bg-[#161A23]">
          {/* Time Axis Header */}
          <div className="flex border-b border-[#2A3142] bg-[#161A23]">
            <div className="w-[210px] shrink-0 border-r border-[#2A3142] px-3.5 py-2.5 text-xs font-semibold text-[#94A0B8]">
              Employee (15m Grid)
            </div>
            <div className="relative h-9 flex-1">
              {timeTicks.map((tick) => {
                const left = toPct(tick.mins);
                const translateClass =
                  tick.align === 'left'
                    ? 'translate-x-1'
                    : tick.align === 'right'
                      ? '-translate-x-full pr-1.5'
                      : '-translate-x-1/2';
                return (
                  <div
                    key={tick.mins}
                    className="absolute top-0 flex h-full flex-col justify-between"
                    style={{ left: `${left}%` }}
                  >
                    <span
                      className={`tabular-nums whitespace-nowrap px-1 pt-1.5 text-[10px] ${translateClass} ${
                        tick.isHour
                          ? 'font-semibold text-[#E6EAF2]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {formatTime(tick.mins)}
                    </span>
                    <span className="h-1.5 w-px bg-[#2A3142]" />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Employee Timeline Rows */}
          {visibleEmployees.map((emp) => {
            const empShifts = dayShifts.filter((s) => s.employeeId === emp.id);
            const unavailBlocks = resolveUnavailabilityForDate(
              emp.id,
              activeDate,
              unavailability
            );
            const empRoles = emp.roleIds
              .map((id) => roleMap.get(id))
              .filter(Boolean);

            return (
              <div
                key={emp.id}
                className="flex border-b border-[#2A3142] last:border-b-0"
              >
                {/* Row Header */}
                <div className="flex w-[210px] shrink-0 flex-col justify-center border-r border-[#2A3142] bg-[#161A23]/80 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: emp.colorAccent }}
                    />
                    <span className="truncate text-sm font-medium text-[#E6EAF2]">
                      {emp.fullName}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {empRoles.map((r) =>
                      r ? <RoleBadge key={r.id} role={r} compact /> : null
                    )}
                  </div>
                </div>

                {/* Interactive Timeline Track */}
                <div
                  ref={(el) => {
                    trackRefs.current[emp.id] = el;
                  }}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = (e.clientX - rect.left) / rect.width;
                    const clickedMins = snapTo15(timelineStart + ratio * totalMinutes);
                    const endMins = Math.min(
                      dayReport.hours.isClosed ? 1110 : dayReport.hours.closeMinutes,
                      clickedMins + 360
                    );
                    onOpenShiftModal({
                      employeeId: emp.id,
                      date: activeDate,
                      startMinutes: clickedMins,
                      endMinutes: Math.max(clickedMins + 60, endMins),
                    });
                  }}
                  className="relative h-16 flex-1 cursor-crosshair bg-[#0F1117]/40 hover:bg-[#1E2330]/30"
                >
                  {/* Vertical 15-min / 1-hour gridlines */}
                  <div
                    className="pointer-events-none absolute inset-0 grid"
                    style={{
                      gridTemplateColumns: `repeat(${slotCount}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: slotCount }, (_, idx) => {
                      const mins = timelineStart + idx * 15;
                      const isHour = mins % 60 === 0;
                      return (
                        <div
                          key={idx}
                          className={`border-r ${
                            isHour ? 'border-[#2A3142]/80' : 'border-[#2A3142]/25'
                          }`}
                        />
                      );
                    })}
                  </div>

                  {/* Hatched Unavailability Bands */}
                  {unavailBlocks.map((block) => {
                    const clampedStart = Math.max(timelineStart, block.startMinutes);
                    const clampedEnd = Math.min(timelineEnd, block.endMinutes);
                    if (clampedEnd <= clampedStart) return null;
                    const left = toPct(clampedStart);
                    const width = ((clampedEnd - clampedStart) / totalMinutes) * 100;
                    const label = block.allDay
                      ? 'Unavailable All Day'
                      : `${formatTime(block.startMinutes)}–${formatTime(block.endMinutes)}`;

                    return (
                      <div
                        key={block.ruleId}
                        title={`${label}${block.reason ? ` (${block.reason})` : ''}`}
                        className="unavail-hatch pointer-events-none absolute bottom-1.5 top-1.5 z-10 flex items-center overflow-hidden rounded px-2 text-[10px] font-medium text-rose-200/90"
                        style={{ left: `${left}%`, width: `${width}%` }}
                      >
                        <span className="truncate">
                          {block.reason ? `${label} · ${block.reason}` : label}
                        </span>
                      </div>
                    );
                  })}

                  {/* Shift Blocks (Draggable + Left/Right Edge Resizable) */}
                  {empShifts.map((sh) => {
                    const isDraggingThis = dragState?.shift.id === sh.id;
                    const start = isDraggingThis
                      ? dragState.previewStart
                      : sh.startMinutes;
                    const end = isDraggingThis ? dragState.previewEnd : sh.endMinutes;
                    const left = toPct(start);
                    const width = ((end - start) / totalMinutes) * 100;
                    const dur = getShiftDurationMinutes({
                      startMinutes: start,
                      endMinutes: end,
                    });
                    const hasBreak = qualifiesForBreak({
                      startMinutes: start,
                      endMinutes: end,
                    });

                    return (
                      <div
                        key={sh.id}
                        onPointerDown={(e) => startPointerDrag(e, sh, 'move')}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onClick={(e) => e.stopPropagation()}
                        className={`group/bar absolute bottom-2 top-2 z-20 flex select-none items-center justify-between rounded-lg border bg-[#1E2330] px-2.5 shadow-md transition-colors ${
                          isDraggingThis
                            ? 'z-30 cursor-grabbing border-indigo-400 bg-[#262D40] ring-2 ring-indigo-500/40'
                            : sh.overrideConflict
                              ? 'cursor-grab border-amber-500/60 hover:border-amber-400'
                              : 'cursor-grab border-[#2A3142] hover:border-indigo-400/70'
                        }`}
                        style={{
                          left: `${left}%`,
                          width: `${Math.max(width, 2)}%`,
                          borderLeftWidth: '3px',
                          borderLeftColor: emp.colorAccent,
                        }}
                      >
                        {/* Left Resize Handle */}
                        <div
                          onPointerDown={(e) => startPointerDrag(e, sh, 'resize-left')}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          title="Drag edge to adjust start time (15m)"
                          className="absolute bottom-0 left-0 top-0 w-2 cursor-ew-resize rounded-l hover:bg-indigo-400/40"
                        />

                        <div className="min-w-0 flex-1 overflow-hidden">
                          <div className="flex items-center gap-1.5">
                            <span className="tabular-nums truncate text-xs font-semibold text-[#E6EAF2]">
                              {formatTime(start)}–{formatTime(end)}
                            </span>
                            <span className="tabular-nums shrink-0 text-[10px] text-[#94A0B8]">
                              ({formatDuration(dur)})
                            </span>
                            {sh.overrideConflict && (
                              <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
                            )}
                          </div>
                          {hasBreak && (
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-teal-300">
                              <Coffee className="h-2.5 w-2.5" />
                              <span>20m break</span>
                            </div>
                          )}
                        </div>

                        {/* Right Resize Handle */}
                        <div
                          onPointerDown={(e) => startPointerDrag(e, sh, 'resize-right')}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          title="Drag edge to adjust end time (15m)"
                          className="absolute bottom-0 right-0 top-0 w-2 cursor-ew-resize rounded-r hover:bg-indigo-400/40"
                        />

                        {/* Live Drag Tooltip */}
                        {isDraggingThis && (
                          <div className="tabular-nums pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-indigo-500 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
                            {formatTime(start)}–{formatTime(end)} • {formatDuration(dur)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Bottom 15-Minute Coverage Headcount Strip */}
          {!dayReport.hours.isClosed && (
            <div className="flex border-t border-[#2A3142] bg-[#161A23]">
              <div className="flex w-[210px] shrink-0 flex-col justify-center border-r border-[#2A3142] px-3.5 py-2">
                <span className="text-xs font-semibold text-[#E6EAF2]">
                  15-Min Coverage
                </span>
                <span className="text-[10px] text-[#94A0B8]">
                  Headcount per slot (click gaps)
                </span>
              </div>
              <div
                className="grid flex-1"
                style={{
                  gridTemplateColumns: `repeat(${timelineSlots.length}, minmax(0, 1fr))`,
                }}
              >
                {timelineSlots.map(({ slotStart, slotEnd, snapshot }) => {
                  const inHours = Boolean(snapshot);
                  const hc = snapshot?.headcount ?? 0;
                  const isUncovered = snapshot?.isUncovered ?? false;
                  const hasViolation = snapshot?.hasViolation ?? false;

                  let cellClass = 'bg-[#0F1117]/40 text-[#64748B]';
                  if (inHours) {
                    if (isUncovered) {
                      cellClass =
                        'bg-rose-500/25 text-rose-200 hover:bg-rose-500/40 cursor-pointer';
                    } else if (hasViolation) {
                      cellClass =
                        'bg-amber-500/22 text-amber-200 hover:bg-amber-500/35 cursor-pointer';
                    } else {
                      cellClass = 'bg-emerald-500/10 text-emerald-300';
                    }
                  }

                  return (
                    <button
                      key={slotStart}
                      type="button"
                      disabled={!inHours}
                      onClick={() =>
                        onOpenWhosAvailable(
                          activeDate,
                          slotStart,
                          Math.min(dayReport.hours.closeMinutes, slotStart + 180)
                        )
                      }
                      title={`${formatTime(slotStart)}–${formatTime(slotEnd)}: ${hc} staff on duty${
                        isUncovered
                          ? ' (Uncovered — click to fill)'
                          : hasViolation
                            ? ' (Coverage rule unmet — click to fill)'
                            : ''
                      }`}
                      className={`tabular-nums flex h-9 items-center justify-center border-r border-[#2A3142]/40 text-[10px] font-semibold transition ${cellClass}`}
                    >
                      {inHours ? hc : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
