import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy } from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import { planCopyPreviousWeek } from '../../engine/conflicts';
import { formatFullDate, formatTime, formatWeekRangeLabel } from '../../engine/time';
import { addDaysISO } from '../../data/seed';
import { Modal } from '../ui/Primitives';

interface CopyWeekModalProps {
  open: boolean;
  onClose: () => void;
}

export function CopyWeekModal({ open, onClose }: CopyWeekModalProps) {
  const {
    weekStart,
    employees,
    operatingHours,
    unavailability,
    shifts,
    deleteShiftsInWeek,
    addShiftsBulk,
  } = useScheduleStore();

  const [mode, setMode] = useState<'merge' | 'replace'>('merge');

  const prevMonday = addDaysISO(weekStart, -7);
  const plan = useMemo(
    () =>
      planCopyPreviousWeek(
        weekStart,
        { operatingHours, unavailability, shifts },
        mode
      ),
    [weekStart, operatingHours, unavailability, shifts, mode]
  );

  const empMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const handleApply = () => {
    if (plan.shiftsToCreate.length === 0) return;
    if (mode === 'replace') {
      deleteShiftsInWeek(weekStart);
    }
    addShiftsBulk(plan.shiftsToCreate);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Copy Previous Week's Rota"
      subtitle={`From ${formatWeekRangeLabel(prevMonday)} → ${formatWeekRangeLabel(weekStart)}`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {plan.sourceCount === 0 ? (
          <div className="rounded-xl border border-dashed border-[#2A3142] p-6 text-center text-xs text-[#94A0B8]">
            No shifts were scheduled in the previous week ({formatWeekRangeLabel(prevMonday)}).
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('merge')}
                className={`rounded-lg border p-3 text-left text-xs transition ${
                  mode === 'merge'
                    ? 'border-indigo-400 bg-indigo-500/15 text-[#E6EAF2]'
                    : 'border-[#2A3142] bg-[#0F1117] text-[#94A0B8]'
                }`}
              >
                <div className="font-semibold">Merge with existing</div>
                <div className="mt-0.5 text-[11px] opacity-80">
                  Keep current shifts; skip overlaps.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode('replace')}
                className={`rounded-lg border p-3 text-left text-xs transition ${
                  mode === 'replace'
                    ? 'border-indigo-400 bg-indigo-500/15 text-[#E6EAF2]'
                    : 'border-[#2A3142] bg-[#0F1117] text-[#94A0B8]'
                }`}
              >
                <div className="font-semibold">Replace target week</div>
                <div className="mt-0.5 text-[11px] opacity-80">
                  Clear current week first, then copy all.
                </div>
              </button>
            </div>

            <div className="rounded-xl border border-[#2A3142] bg-[#0F1117] p-3.5 text-xs">
              <div className="flex items-center justify-between text-[#E6EAF2]">
                <span>Shifts ready to copy:</span>
                <strong className="tabular-nums">{plan.shiftsToCreate.length}</strong>
              </div>
              {plan.skippedDoubleBooked > 0 && (
                <div className="mt-1 flex items-center justify-between text-[#94A0B8]">
                  <span>Skipped (already booked):</span>
                  <span className="tabular-nums">{plan.skippedDoubleBooked}</span>
                </div>
              )}
            </div>

            {plan.flaggedConflicts.length > 0 ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs">
                <div className="mb-2 flex items-center gap-2 font-semibold text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {plan.flaggedConflicts.length} shift
                    {plan.flaggedConflicts.length > 1 ? 's' : ''} flagged with conflicts
                  </span>
                </div>
                <p className="mb-2 text-[11px] text-amber-200/80">
                  These will be copied with a visible warning icon so you can review or reassign them:
                </p>
                <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  {plan.flaggedConflicts.map((fc, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-[#0F1117]/75 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="font-medium text-[#E6EAF2]">
                        {empMap.get(fc.shift.employeeId)?.fullName ?? 'Staff'} •{' '}
                        {formatFullDate(fc.shift.date)} (
                        {formatTime(fc.shift.startMinutes)}–{formatTime(fc.shift.endMinutes)})
                      </div>
                      <div className="text-amber-300">
                        {fc.conflicts.map((c) => c.message).join(' • ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Zero unavailability or operating-hours conflicts detected!</span>
              </div>
            )}
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-[#2A3142] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#2A3142] px-3.5 py-1.5 text-xs text-[#94A0B8] hover:bg-[#252B3B]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={plan.shiftsToCreate.length === 0}
            onClick={handleApply}
            className="flex items-center gap-1.5 rounded-md bg-indigo-500 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy {plan.shiftsToCreate.length} Shifts
          </button>
        </div>
      </div>
    </Modal>
  );
}
