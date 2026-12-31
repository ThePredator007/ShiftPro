import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import {
  DEFAULT_AUTO_GENERATE_OPTIONS,
  generateWeeklyRota,
  type AutoGenerateOptions,
} from '../../engine/autoGenerator';
import { formatDuration, formatWeekRangeLabel } from '../../engine/time';
import { Modal } from '../ui/Primitives';

interface AutoGenerateModalProps {
  open: boolean;
  onClose: () => void;
}

export function AutoGenerateModal({ open, onClose }: AutoGenerateModalProps) {
  const {
    weekStart,
    weeklyHoursBudget,
    setWeeklyHoursBudget,
    employees,
    roles,
    operatingHours,
    coverageRules,
    unavailability,
    shifts,
    deleteShiftsInWeek,
    addShiftsBulk,
  } = useScheduleStore();

  const [options, setOptions] = useState<AutoGenerateOptions>(
    DEFAULT_AUTO_GENERATE_OPTIONS
  );

  const effectiveOptions = useMemo<AutoGenerateOptions>(
    () => ({
      ...options,
      maxWeeklyTotalHours: weeklyHoursBudget ?? null,
    }),
    [options, weeklyHoursBudget]
  );

  const preview = useMemo(() => {
    if (!open) return null;
    return generateWeeklyRota(
      weekStart,
      {
        employees,
        roles,
        operatingHours,
        coverageRules,
        unavailability,
        shifts,
      },
      effectiveOptions
    );
  }, [
    open,
    weekStart,
    employees,
    roles,
    operatingHours,
    coverageRules,
    unavailability,
    shifts,
    effectiveOptions,
  ]);

  const handleApply = () => {
    if (!preview || preview.shiftsToCreate.length === 0) return;
    if (options.mode === 'replace_week') {
      deleteShiftsInWeek(weekStart);
    }
    addShiftsBulk(preview.shiftsToCreate);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Auto-Generate Weekly Rota"
      subtitle={`Week of ${formatWeekRangeLabel(weekStart)} — respects roles, coverage rules, contracted hours, budget & unavailability`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Mode Switcher */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setOptions((o) => ({ ...o, mode: 'replace_week' }))}
            className={`rounded-xl border p-3 text-left text-xs transition ${
              options.mode === 'replace_week'
                ? 'border-indigo-400 bg-indigo-500/15 text-[#E6EAF2]'
                : 'border-[#2A3142] bg-[#0F1117] text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <div className="font-semibold">Generate Fresh Week (Replace)</div>
            <div className="mt-0.5 text-[11px] opacity-80">
              Clears this week's shifts and builds a balanced schedule from scratch.
            </div>
          </button>

          <button
            type="button"
            onClick={() => setOptions((o) => ({ ...o, mode: 'fill_gaps' }))}
            className={`rounded-xl border p-3 text-left text-xs transition ${
              options.mode === 'fill_gaps'
                ? 'border-indigo-400 bg-indigo-500/15 text-[#E6EAF2]'
                : 'border-[#2A3142] bg-[#0F1117] text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <div className="font-semibold">Fill Gaps Only (Keep Existing)</div>
            <div className="mt-0.5 text-[11px] opacity-80">
              Keeps your current shifts and adds shifts to fix uncovered slots & rules.
            </div>
          </button>
        </div>

        {/* Constraints Controls */}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#2A3142] bg-[#0F1117] p-3.5 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] text-[#94A0B8]">
              Weekly Hours Limit
            </label>
            <input
              type="number"
              min="0"
              step="1"
              placeholder="No limit"
              value={weeklyHoursBudget ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                  setWeeklyHoursBudget(null);
                } else {
                  const num = Number(raw);
                  setWeeklyHoursBudget(Number.isFinite(num) && num > 0 ? num : null);
                }
              }}
              className="tabular-nums w-full rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2] outline-none focus:border-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#94A0B8]">
              Min Shift Length
            </label>
            <select
              value={options.minShiftMinutes}
              onChange={(e) =>
                setOptions((o) => ({
                  ...o,
                  minShiftMinutes: Number(e.target.value),
                }))
              }
              className="w-full rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2]"
            >
              <option value={180}>3 hours</option>
              <option value={240}>4 hours</option>
              <option value={300}>5 hours</option>
              <option value={360}>6 hours</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#94A0B8]">
              Max Shift Length
            </label>
            <select
              value={options.maxShiftMinutes}
              onChange={(e) =>
                setOptions((o) => ({
                  ...o,
                  maxShiftMinutes: Number(e.target.value),
                }))
              }
              className="w-full rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2]"
            >
              <option value={420}>7 hours</option>
              <option value={480}>8 hours</option>
              <option value={540}>9 hours</option>
              <option value={600}>10 hours</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#94A0B8]">
              Max Days / Week
            </label>
            <select
              value={options.maxDaysPerWeek}
              onChange={(e) =>
                setOptions((o) => ({
                  ...o,
                  maxDaysPerWeek: Number(e.target.value),
                }))
              }
              className="w-full rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2]"
            >
              <option value={4}>4 days</option>
              <option value={5}>5 days</option>
              <option value={6}>6 days</option>
              <option value={7}>7 days</option>
            </select>
          </div>
        </div>

        {/* Toggle Checkboxes */}
        <div className="flex flex-wrap gap-4 text-xs text-[#E6EAF2]">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={options.fillContractedHours}
              onChange={(e) =>
                setOptions((o) => ({ ...o, fillContractedHours: e.target.checked }))
              }
              className="accent-indigo-500"
            />
            Top up remaining contracted hours (within budget)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={options.allowOvertimeForCoverage}
              onChange={(e) =>
                setOptions((o) => ({
                  ...o,
                  allowOvertimeForCoverage: e.target.checked,
                }))
              }
              className="accent-amber-500"
            />
            Allow overtime if needed to satisfy a coverage rule
          </label>
        </div>

        {/* Live Preview Summary */}
        {preview && (
          <div className="space-y-3 rounded-xl border border-[#2A3142] bg-[#0F1117] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A3142] pb-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[#94A0B8]">
                  Total Hours:{' '}
                  <strong
                    className={`tabular-nums ${
                      preview.exceedsBudget
                        ? 'text-rose-400'
                        : preview.budgetMinutes !== null
                          ? 'text-emerald-400'
                          : 'text-[#E6EAF2]'
                    }`}
                  >
                    {formatDuration(preview.totalScheduledMinutes)}
                    {preview.budgetMinutes !== null
                      ? ` / ${formatDuration(preview.budgetMinutes)}`
                      : ''}
                  </strong>
                </span>
                <span className="text-[#2A3142]">|</span>
                <span className="text-[#94A0B8]">
                  Shifts:{' '}
                  <strong className="tabular-nums text-[#E6EAF2]">
                    {preview.shiftsToCreate.length}
                  </strong>
                </span>
                <span className="text-[#2A3142]">|</span>
                <span className="text-[#94A0B8]">
                  Alerts:{' '}
                  <strong
                    className={`tabular-nums ${
                      preview.violationsAfter === 0
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {preview.violationsAfter}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {preview.exceedsBudget && preview.budgetMinutes !== null && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
                    <AlertTriangle className="h-3 w-3" />
                    +{formatDuration(preview.totalScheduledMinutes - preview.budgetMinutes)} Over Budget
                  </span>
                )}
                {preview.violationsAfter === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    100% Rules Covered
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    {preview.violationsAfter} unresolved
                  </span>
                )}
              </div>
            </div>

            {/* Projected Per-Employee Hours Table */}
            <div className="max-h-48 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[11px] text-[#94A0B8]">
                    <th className="pb-1.5 font-medium">Employee</th>
                    <th className="pb-1.5 font-medium">Days</th>
                    <th className="pb-1.5 text-right font-medium">
                      Projected / Contracted
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2A3142]/60">
                  {preview.employeeBreakdown.map((row) => {
                    const diff = row.afterMinutes - row.contractedMinutes;
                    const color =
                      diff > 0
                        ? 'text-rose-400'
                        : diff === 0
                          ? 'text-emerald-400'
                          : 'text-sky-300';
                    return (
                      <tr key={row.employeeId}>
                        <td className="py-1.5 font-medium text-[#E6EAF2]">
                          {row.fullName}
                        </td>
                        <td className="tabular-nums py-1.5 text-[#94A0B8]">
                          {row.daysScheduled}d
                        </td>
                        <td className={`tabular-nums py-1.5 text-right font-semibold ${color}`}>
                          {formatDuration(row.afterMinutes)} /{' '}
                          {formatDuration(row.contractedMinutes)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {preview.warnings.length > 0 && (
              <div
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  preview.exceedsBudget
                    ? 'border-rose-500/40 bg-rose-500/12 text-rose-200'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                }`}
              >
                {preview.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Actions */}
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
            disabled={!preview || preview.shiftsToCreate.length === 0}
            onClick={handleApply}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Apply Generated Rota ({preview?.shiftsToCreate.length ?? 0} shifts)
          </button>
        </div>
      </div>
    </Modal>
  );
}
