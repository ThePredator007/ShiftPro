import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Coffee, Copy, ShieldAlert, Trash2 } from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import type { ISODate, MinutesFromMidnight, Shift } from '../../types/schedule';
import {
  formatDuration,
  formatFullDate,
  formatTime,
  getShiftDurationMinutes,
  qualifiesForBreak,
  resolveOperatingHours,
} from '../../engine/time';
import { validateShiftPlacement } from '../../engine/conflicts';
import { Modal, TimeSelect } from '../ui/Primitives';

export interface ShiftModalInitial {
  shift?: Shift;
  employeeId?: string;
  date?: ISODate;
  startMinutes?: MinutesFromMidnight;
  endMinutes?: MinutesFromMidnight;
}

interface ShiftModalProps {
  open: boolean;
  initial: ShiftModalInitial | null;
  onClose: () => void;
}

export function ShiftModal({ open, initial, onClose }: ShiftModalProps) {
  const {
    employees,
    operatingHours,
    unavailability,
    shifts,
    addShift,
    updateShift,
    deleteShift,
  } = useScheduleStore();

  const activeEmployees = useMemo(
    () => employees.filter((e) => !e.archived || e.id === initial?.shift?.employeeId),
    [employees, initial]
  );

  const [employeeId, setEmployeeId] = useState('');
  const [date, setDate] = useState('');
  const [startMinutes, setStartMinutes] = useState(390);
  const [endMinutes, setEndMinutes] = useState(870);
  const [notes, setNotes] = useState('');
  const [confirmOverride, setConfirmOverride] = useState(false);

  useEffect(() => {
    if (!open || !initial) return;
    if (initial.shift) {
      setEmployeeId(initial.shift.employeeId);
      setDate(initial.shift.date);
      setStartMinutes(initial.shift.startMinutes);
      setEndMinutes(initial.shift.endMinutes);
      setNotes(initial.shift.notes ?? '');
      setConfirmOverride(Boolean(initial.shift.overrideConflict));
    } else {
      const targetDate = initial.date ?? '';
      const { config } = targetDate
        ? resolveOperatingHours(targetDate, operatingHours)
        : { config: { isClosed: false, openMinutes: 390, closeMinutes: 1110 } };

      setEmployeeId(initial.employeeId ?? activeEmployees[0]?.id ?? '');
      setDate(targetDate);
      setStartMinutes(initial.startMinutes ?? config.openMinutes);
      setEndMinutes(
        initial.endMinutes ??
          Math.min(config.closeMinutes, (initial.startMinutes ?? config.openMinutes) + 480)
      );
      setNotes('');
      setConfirmOverride(false);
    }
  }, [open, initial, operatingHours, activeEmployees]);

  const { config: dayHours } = useMemo(
    () =>
      date
        ? resolveOperatingHours(date, operatingHours)
        : { config: { isClosed: false, openMinutes: 390, closeMinutes: 1110 } },
    [date, operatingHours]
  );

  const validation = useMemo(() => {
    if (!employeeId || !date || endMinutes <= startMinutes) {
      return { valid: false, hardBlocked: true, conflicts: [] };
    }
    return validateShiftPlacement(
      { employeeId, date, startMinutes, endMinutes },
      { operatingHours, unavailability, shifts },
      initial?.shift?.id
    );
  }, [employeeId, date, startMinutes, endMinutes, operatingHours, unavailability, shifts, initial]);

  const duration = getShiftDurationMinutes({ startMinutes, endMinutes });
  const hasBreak = qualifiesForBreak({ startMinutes, endMinutes });
  const needsOverride = !validation.valid && !validation.hardBlocked;
  const canSave =
    Boolean(employeeId && date && duration >= 30) &&
    !validation.hardBlocked &&
    (validation.valid || confirmOverride);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;

    const overrideConflict = needsOverride
      ? {
          acknowledgedAt: new Date().toISOString(),
          reasons: validation.conflicts.map((c) => c.message),
        }
      : undefined;

    if (initial?.shift) {
      updateShift(initial.shift.id, {
        employeeId,
        date,
        startMinutes,
        endMinutes,
        notes: notes.trim() || undefined,
        overrideConflict,
      });
    } else {
      addShift({
        employeeId,
        date,
        startMinutes,
        endMinutes,
        notes: notes.trim() || undefined,
        overrideConflict,
      });
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial?.shift ? 'Edit Shift' : 'Schedule New Shift'}
      subtitle={date ? `${formatFullDate(date)} • Store ${dayHours.isClosed ? 'Closed' : `${formatTime(dayHours.openMinutes)}–${formatTime(dayHours.closeMinutes)}`}` : undefined}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-[#94A0B8]">Employee</label>
            <select
              value={employeeId}
              onChange={(e) => {
                setEmployeeId(e.target.value);
                setConfirmOverride(false);
              }}
              className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
            >
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id} className="bg-[#161A23]">
                  {emp.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#94A0B8]">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setConfirmOverride(false);
              }}
              className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
            />
          </div>
        </div>

        {/* Time Pickers + Quick Presets */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs text-[#94A0B8]">Shift Window (15-min steps)</label>
            {!dayHours.isClosed && (
              <div className="flex gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setStartMinutes(dayHours.openMinutes);
                    setEndMinutes(Math.min(dayHours.closeMinutes, dayHours.openMinutes + 480));
                  }}
                  className="rounded bg-[#1E2330] px-2 py-0.5 text-[#94A0B8] hover:text-[#E6EAF2]"
                >
                  Open (8h)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStartMinutes(Math.max(dayHours.openMinutes, dayHours.closeMinutes - 450));
                    setEndMinutes(dayHours.closeMinutes);
                  }}
                  className="rounded bg-[#1E2330] px-2 py-0.5 text-[#94A0B8] hover:text-[#E6EAF2]"
                >
                  Close (7.5h)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStartMinutes(dayHours.openMinutes);
                    setEndMinutes(dayHours.closeMinutes);
                  }}
                  className="rounded bg-[#1E2330] px-2 py-0.5 text-[#94A0B8] hover:text-[#E6EAF2]"
                >
                  Full Day
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <TimeSelect
              value={startMinutes}
              max={1410}
              onChange={(v) => {
                setStartMinutes(v);
                if (endMinutes <= v + 15) setEndMinutes(Math.min(1440, v + 60));
                setConfirmOverride(false);
              }}
              className="flex-1"
            />
            <span className="text-xs text-[#94A0B8]">to</span>
            <TimeSelect
              value={endMinutes}
              min={startMinutes + 30}
              onChange={(v) => {
                setEndMinutes(v);
                setConfirmOverride(false);
              }}
              className="flex-1"
            />
          </div>

          {/* Duration & Non-Deducting Break Summary */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A3142] bg-[#0F1117] px-3 py-2 text-xs">
            <span className="tabular-nums text-[#E6EAF2]">
              Worked Duration: <strong>{formatDuration(duration)}</strong>
            </span>
            {hasBreak ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-500/35 bg-teal-500/12 px-2 py-0.5 text-[11px] font-medium text-teal-300">
                <Coffee className="h-3 w-3" />
                20m break (non-deducting)
              </span>
            ) : (
              <span className="text-[11px] text-[#94A0B8]">
                No break required (≤ 6h)
              </span>
            )}
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="mb-1 block text-xs text-[#94A0B8]">Notes (Optional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Delivery check-in, training cover"
            className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-3 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
          />
        </div>

        {/* Real-Time Conflict Feedback */}
        {validation.conflicts.length > 0 && (
          <div
            className={`rounded-xl border p-3.5 text-xs ${
              validation.hardBlocked
                ? 'border-rose-500/50 bg-rose-500/10 text-rose-200'
                : 'border-amber-500/45 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="mb-1.5 flex items-center gap-2 font-semibold">
              {validation.hardBlocked ? (
                <ShieldAlert className="h-4 w-4 text-rose-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-400" />
              )}
              <span>
                {validation.hardBlocked
                  ? 'Scheduling Conflict (Blocked)'
                  : 'Scheduling Conflict Detected'}
              </span>
            </div>
            <ul className="list-disc space-y-1 pl-5">
              {validation.conflicts.map((c, idx) => (
                <li key={idx}>{c.message}</li>
              ))}
            </ul>

            {needsOverride && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-amber-500/35 bg-[#0F1117]/70 px-3 py-2 font-medium text-amber-200">
                <input
                  type="checkbox"
                  checked={confirmOverride}
                  onChange={(e) => setConfirmOverride(e.target.checked)}
                  className="accent-amber-500"
                />
                Manager Override — assign anyway and mark shift with a warning icon
              </label>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-between border-t border-[#2A3142] pt-3">
          {initial?.shift ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  deleteShift(initial.shift!.id);
                  onClose();
                }}
                className="flex items-center gap-1 rounded-md border border-rose-500/35 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
              <button
                type="button"
                onClick={() => {
                  // Switch modal into duplicate mode for next day or same employee
                  const nextShift = initial.shift!;
                  addShift({
                    employeeId: nextShift.employeeId,
                    date: nextShift.date,
                    startMinutes: Math.min(1380, nextShift.endMinutes + 30),
                    endMinutes: Math.min(1440, nextShift.endMinutes + 150),
                  });
                  onClose();
                }}
                title="Add split shift after this one"
                className="hidden items-center gap-1 rounded-md border border-[#2A3142] px-2.5 py-1.5 text-xs text-[#94A0B8] hover:bg-[#252B3B]"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#2A3142] px-3 py-1.5 text-xs text-[#94A0B8] hover:bg-[#252B3B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="rounded-md bg-indigo-500 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {needsOverride
                ? 'Override & Save'
                : initial?.shift
                  ? 'Save Changes'
                  : 'Create Shift'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
