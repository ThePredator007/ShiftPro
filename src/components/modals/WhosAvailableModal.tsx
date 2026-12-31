import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, UserCheck } from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import type { ISODate, MinutesFromMidnight } from '../../types/schedule';
import {
  formatDuration,
  formatFullDate,
  getWeekDates,
  resolveOperatingHours,
} from '../../engine/time';
import { findAvailableEmployees } from '../../engine/hours';
import { Modal, RoleBadge, TimeSelect } from '../ui/Primitives';

interface WhosAvailableModalProps {
  open: boolean;
  date: ISODate | null;
  initialStart?: MinutesFromMidnight;
  initialEnd?: MinutesFromMidnight;
  onClose: () => void;
}

export function WhosAvailableModal({
  open,
  date,
  initialStart,
  initialEnd,
  onClose,
}: WhosAvailableModalProps) {
  const {
    employees,
    roles,
    operatingHours,
    unavailability,
    shifts,
    weekStart,
    addShift,
  } = useScheduleStore();

  const [startMinutes, setStartMinutes] = useState(390);
  const [endMinutes, setEndMinutes] = useState(870);
  const [roleFilter, setRoleFilter] = useState<string | 'all'>('all');

  useEffect(() => {
    if (!open || !date) return;
    const { config } = resolveOperatingHours(date, operatingHours);
    const s = initialStart ?? config.openMinutes;
    const e = initialEnd ?? Math.min(config.closeMinutes, s + 360);
    setStartMinutes(s);
    setEndMinutes(e > s ? e : Math.min(1440, s + 120));
    setRoleFilter('all');
  }, [open, date, initialStart, initialEnd, operatingHours]);

  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);

  const suggestions = useMemo(() => {
    if (!date || endMinutes <= startMinutes) return [];
    return findAvailableEmployees(
      date,
      startMinutes,
      endMinutes,
      weekDates,
      { employees, operatingHours, unavailability, shifts },
      roleFilter
    );
  }, [
    date,
    startMinutes,
    endMinutes,
    weekDates,
    employees,
    operatingHours,
    unavailability,
    shifts,
    roleFilter,
  ]);

  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Who's Available?"
      subtitle={
        date
          ? `${formatFullDate(date)} — sorted by most remaining contracted hours`
          : undefined
      }
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {/* Time Window & Role Filter */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#2A3142] bg-[#0F1117] p-3">
          <div className="flex items-center gap-1.5">
            <TimeSelect
              value={startMinutes}
              max={1410}
              onChange={(v) => {
                setStartMinutes(v);
                if (endMinutes <= v + 15) setEndMinutes(Math.min(1440, v + 60));
              }}
            />
            <span className="text-xs text-[#94A0B8]">–</span>
            <TimeSelect
              value={endMinutes}
              min={startMinutes + 30}
              onChange={setEndMinutes}
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="ml-auto rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1.5 text-xs text-[#E6EAF2]"
          >
            <option value="all">All Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        {/* Results */}
        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {suggestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#2A3142] p-6 text-center text-xs text-[#94A0B8]">
              No active employees are completely free for this slot and role filter.
            </div>
          ) : (
            suggestions.map((item) => {
              const rem = item.remainingMinutes;
              const remBadgeClass =
                rem > 0
                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                  : rem === 0
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30';

              return (
                <div
                  key={item.employee.id}
                  className="flex items-center justify-between rounded-xl border border-[#2A3142] bg-[#1E2330] px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.employee.colorAccent }}
                      />
                      <span className="truncate text-sm font-medium text-[#E6EAF2]">
                        {item.employee.fullName}
                      </span>
                      <span
                        className={`tabular-nums rounded-full border px-2 py-0.5 text-[11px] font-medium ${remBadgeClass}`}
                      >
                        {rem > 0
                          ? `${formatDuration(rem)} left`
                          : rem === 0
                            ? 'Contracted met'
                            : `${formatDuration(Math.abs(rem))} over`}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {item.employee.roleIds.map((rid) => {
                        const r = roleMap.get(rid);
                        return r ? <RoleBadge key={rid} role={r} compact /> : null;
                      })}
                      <span className="tabular-nums text-[11px] text-[#94A0B8]">
                        • {formatDuration(item.assignedMinutes)} /{' '}
                        {formatDuration(item.contractedMinutes)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!date) return;
                      addShift({
                        employeeId: item.employee.id,
                        date,
                        startMinutes,
                        endMinutes,
                      });
                      onClose();
                    }}
                    className="ml-3 flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Assign
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#2A3142] pt-2 text-[11px] text-[#94A0B8]">
          <span className="flex items-center gap-1">
            <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
            Excludes unavailable & already-scheduled staff
          </span>
          <span className="flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-indigo-400" />
            {suggestions.length} available
          </span>
        </div>
      </div>
    </Modal>
  );
}
