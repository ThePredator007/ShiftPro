import { RotateCcw } from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import {
  WEEKDAYS,
  WEEKDAY_FULL_LABELS,
  WEEKDAY_LABELS,
} from '../../types/schedule';
import {
  formatDayHeaderDate,
  getWeekDates,
  getWeekdayFromISO,
  resolveOperatingHours,
} from '../../engine/time';
import { Drawer, TimeSelect } from '../ui/Primitives';

interface OperatingHoursDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function OperatingHoursDrawer({ open, onClose }: OperatingHoursDrawerProps) {
  const {
    operatingHours,
    weekStart,
    updateWeeklyHours,
    setDateHoursOverride,
    clearDateHoursOverride,
  } = useScheduleStore();

  const weekDates = getWeekDates(weekStart);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Store Operating Hours"
      subtitle="15-minute precision defaults plus date-specific overrides for the active week."
      widthClass="max-w-xl"
    >
      {/* Section 1: Date-specific overrides for the active week */}
      <section className="mb-7">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              Active Week Overrides
            </h3>
            <p className="text-xs text-[#94A0B8]">
              Adjust a specific date (e.g. Thu close 18:45) without changing your weekly template.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {weekDates.map((date) => {
            const weekday = getWeekdayFromISO(date);
            const { config, isOverride } = resolveOperatingHours(date, operatingHours);

            return (
              <div
                key={date}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                  isOverride
                    ? 'border-indigo-500/45 bg-indigo-500/8'
                    : 'border-[#2A3142] bg-[#1E2330]'
                }`}
              >
                <div className="min-w-[115px]">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-[#E6EAF2]">
                    <span>{WEEKDAY_LABELS[weekday]}</span>
                    <span className="text-xs font-normal text-[#94A0B8]">
                      {formatDayHeaderDate(date)}
                    </span>
                  </div>
                  {isOverride && (
                    <span className="text-[10px] font-medium text-indigo-300">
                      Date Override Active
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-[#94A0B8]">
                    <input
                      type="checkbox"
                      checked={config.isClosed}
                      onChange={(e) =>
                        setDateHoursOverride(date, {
                          ...config,
                          isClosed: e.target.checked,
                        })
                      }
                      className="accent-rose-500"
                    />
                    Closed
                  </label>

                  <TimeSelect
                    disabled={config.isClosed}
                    value={config.openMinutes}
                    max={config.closeMinutes - 15}
                    onChange={(openMinutes) =>
                      setDateHoursOverride(date, { ...config, openMinutes })
                    }
                  />
                  <span className="text-xs text-[#94A0B8]">–</span>
                  <TimeSelect
                    disabled={config.isClosed}
                    value={config.closeMinutes}
                    min={config.openMinutes + 15}
                    onChange={(closeMinutes) =>
                      setDateHoursOverride(date, { ...config, closeMinutes })
                    }
                  />

                  {isOverride ? (
                    <button
                      type="button"
                      onClick={() => clearDateHoursOverride(date)}
                      className="rounded p-1.5 text-indigo-300 hover:bg-indigo-500/20"
                      title="Revert to weekly default"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <div className="w-6" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Weekly Default Template */}
      <section>
        <div className="mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A0B8]">
            Weekly Default Template
          </h3>
          <p className="text-xs text-[#94A0B8]">
            Applies to all weeks unless a date-specific override is set.
          </p>
        </div>

        <div className="space-y-2">
          {WEEKDAYS.map((day) => {
            const cfg = operatingHours.weeklyDefaults[day];
            return (
              <div
                key={day}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A3142] bg-[#1E2330] px-3.5 py-2.5"
              >
                <span className="min-w-[100px] text-sm font-medium text-[#E6EAF2]">
                  {WEEKDAY_FULL_LABELS[day]}
                </span>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-[#94A0B8]">
                    <input
                      type="checkbox"
                      checked={cfg.isClosed}
                      onChange={(e) =>
                        updateWeeklyHours(day, { ...cfg, isClosed: e.target.checked })
                      }
                      className="accent-rose-500"
                    />
                    Closed
                  </label>
                  <TimeSelect
                    disabled={cfg.isClosed}
                    value={cfg.openMinutes}
                    max={cfg.closeMinutes - 15}
                    onChange={(openMinutes) =>
                      updateWeeklyHours(day, { ...cfg, openMinutes })
                    }
                  />
                  <span className="text-xs text-[#94A0B8]">–</span>
                  <TimeSelect
                    disabled={cfg.isClosed}
                    value={cfg.closeMinutes}
                    min={cfg.openMinutes + 15}
                    onChange={(closeMinutes) =>
                      updateWeeklyHours(day, { ...cfg, closeMinutes })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </Drawer>
  );
}
