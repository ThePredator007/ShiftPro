import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Download,
  GanttChart,
  Layers,
  LayoutGrid,
  Plus,
  ShieldCheck,
  Sparkles,
  UserSearch,
  Users,
} from 'lucide-react';
import { useScheduleStore } from './store/useScheduleStore';
import type { ISODate, MinutesFromMidnight } from './types/schedule';
import {
  formatDuration,
  formatWeekRangeLabel,
  getWeekDates,
} from './engine/time';
import { computeWeeklySummary } from './engine/hours';
import { evaluateWeekCoverage } from './engine/coverage';
import { WeeklyMatrixView } from './components/schedule/WeeklyMatrixView';
import { DailyTimelineView } from './components/schedule/DailyTimelineView';
import { StaffDrawer } from './components/drawers/StaffDrawer';
import { OperatingHoursDrawer } from './components/drawers/OperatingHoursDrawer';
import { CoverageRulesDrawer } from './components/drawers/CoverageRulesDrawer';
import { ShiftModal, type ShiftModalInitial } from './components/modals/ShiftModal';
import {
  ConflictOverrideModal,
  type PendingDropOverride,
} from './components/modals/ConflictOverrideModal';
import { WhosAvailableModal } from './components/modals/WhosAvailableModal';
import { CopyWeekModal } from './components/modals/CopyWeekModal';
import { ExportStudioModal } from './components/modals/ExportStudioModal';
import { BackupModal } from './components/modals/BackupModal';
import { AutoGenerateModal } from './components/modals/AutoGenerateModal';

export default function App() {
  const {
    storeName,
    weeklyHoursBudget,
    weekStart,
    activeView,
    selectedDate,
    roleFilterId,
    groupByRole,
    roles,
    employees,
    operatingHours,
    coverageRules,
    shifts,
    navigateWeek,
    goToCurrentWeek,
    setActiveView,
    setSelectedDate,
    setRoleFilterId,
    setGroupByRole,
    setWeeklyHoursBudget,
  } = useScheduleStore();

  // Drawers & Modals state
  const [staffDrawerOpen, setStaffDrawerOpen] = useState(false);
  const [staffDrawerEmpId, setStaffDrawerEmpId] = useState<string | null>(null);
  const [hoursDrawerOpen, setHoursDrawerOpen] = useState(false);
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [copyWeekOpen, setCopyWeekOpen] = useState(false);
  const [autoGenOpen, setAutoGenOpen] = useState(false);

  const [shiftModalInitial, setShiftModalInitial] =
    useState<ShiftModalInitial | null>(null);
  const [pendingOverride, setPendingOverride] =
    useState<PendingDropOverride | null>(null);
  const [whosAvailableState, setWhosAvailableState] = useState<{
    open: boolean;
    date: ISODate | null;
    start?: MinutesFromMidnight;
    end?: MinutesFromMidnight;
  }>({ open: false, date: null });

  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);
  const summary = useMemo(
    () => computeWeeklySummary(employees, weekDates, shifts),
    [employees, weekDates, shifts]
  );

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

  const totalAlerts = useMemo(
    () =>
      Object.values(weekCoverage).reduce(
        (acc, rep) => acc + rep.violations.length,
        0
      ),
    [weekCoverage]
  );

  const firstAlertDate = useMemo(
    () => weekDates.find((d) => weekCoverage[d].violations.length > 0) ?? weekDates[0],
    [weekDates, weekCoverage]
  );

  const budgetMinutes =
    weeklyHoursBudget != null && weeklyHoursBudget > 0
      ? Math.round(weeklyHoursBudget * 60)
      : null;
  const isOverBudget =
    budgetMinutes !== null && summary.totalScheduledMinutes > budgetMinutes;

  const deltaColor =
    summary.deltaMinutes > 0
      ? 'text-rose-400'
      : summary.deltaMinutes < 0
        ? 'text-sky-400'
        : 'text-emerald-400';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0F1117] text-[#E6EAF2]">
      {/* Top Navigation Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2A3142] bg-[#161A23] px-4 py-2.5">
        {/* Left: Brand & Week Navigation */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 pr-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
              <Calendar className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-[#E6EAF2]">
                ShiftPro
              </div>
              <div className="max-w-[160px] truncate text-[11px] text-[#94A0B8]">
                {storeName}
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-[#2A3142]" />

          {/* Week Navigator */}
          <div className="flex items-center gap-1 rounded-lg border border-[#2A3142] bg-[#0F1117] p-1">
            <button
              type="button"
              onClick={() => navigateWeek(-1)}
              className="rounded-md p-1 text-[#94A0B8] hover:bg-[#1E2330] hover:text-[#E6EAF2]"
              title="Previous week"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="tabular-nums min-w-[148px] px-2 text-center text-xs font-semibold text-[#E6EAF2]">
              {formatWeekRangeLabel(weekStart)}
            </span>
            <button
              type="button"
              onClick={() => navigateWeek(1)}
              className="rounded-md p-1 text-[#94A0B8] hover:bg-[#1E2330] hover:text-[#E6EAF2]"
              title="Next week"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={goToCurrentWeek}
            className="rounded-lg border border-[#2A3142] bg-[#1E2330] px-2.5 py-1.5 text-xs font-medium text-[#94A0B8] hover:text-[#E6EAF2]"
          >
            This Week
          </button>

          {/* View Switcher */}
          <div className="flex items-center gap-1 rounded-lg border border-[#2A3142] bg-[#0F1117] p-1">
            <button
              type="button"
              onClick={() => setActiveView('weekly')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                activeView === 'weekly'
                  ? 'bg-[#1E2330] text-white shadow-sm'
                  : 'text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Weekly Matrix
            </button>
            <button
              type="button"
              onClick={() => setActiveView('daily')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                activeView === 'daily'
                  ? 'bg-[#1E2330] text-white shadow-sm'
                  : 'text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <GanttChart className="h-3.5 w-3.5" />
              Daily Timeline
            </button>
          </div>
        </div>

        {/* Right: Config & Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoGenOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30"
            title="Automatically generate shifts from staff, rules & unavailability"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
            <span>Auto-Generate</span>
          </button>

          <button
            type="button"
            onClick={() => setCopyWeekOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#1E2330] px-2.5 py-1.5 text-xs font-medium text-[#E6EAF2] hover:bg-[#252B3B]"
            title="Copy previous week's shifts"
          >
            <Copy className="h-3.5 w-3.5 text-[#94A0B8]" />
            <span className="hidden 2xl:inline">Copy Prev Week</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStaffDrawerEmpId(null);
              setStaffDrawerOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#1E2330] px-2.5 py-1.5 text-xs font-medium text-[#E6EAF2] hover:bg-[#252B3B]"
          >
            <Users className="h-3.5 w-3.5 text-indigo-400" />
            <span>Staff</span>
          </button>

          <button
            type="button"
            onClick={() => setHoursDrawerOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#1E2330] px-2.5 py-1.5 text-xs font-medium text-[#E6EAF2] hover:bg-[#252B3B]"
          >
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            <span>Hours</span>
          </button>

          <button
            type="button"
            onClick={() => setRulesDrawerOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#1E2330] px-2.5 py-1.5 text-xs font-medium text-[#E6EAF2] hover:bg-[#252B3B]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Rules</span>
          </button>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={() => setBackupOpen(true)}
            className="rounded-lg border border-[#2A3142] bg-[#1E2330] p-1.5 text-[#94A0B8] hover:bg-[#252B3B] hover:text-[#E6EAF2]"
            title="Workspace Settings & JSON Backup"
          >
            <Database className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Global Weekly Summary & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2A3142] bg-[#0F1117] px-4 py-2">
        {/* Metrics */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div
            className={`flex items-center gap-1.5 rounded-md px-2 py-0.5 transition ${
              isOverBudget
                ? 'border border-rose-500/55 bg-rose-500/15 text-rose-300'
                : ''
            }`}
            title={
              isOverBudget && budgetMinutes !== null
                ? `Total scheduled hours exceed weekly budget (${formatDuration(budgetMinutes)}) by +${formatDuration(summary.totalScheduledMinutes - budgetMinutes)}`
                : 'Total scheduled team hours for this week'
            }
          >
            <span className={isOverBudget ? 'font-medium text-rose-300' : 'text-[#94A0B8]'}>
              Total Hours:
            </span>
            <span
              className={`tabular-nums font-bold ${
                isOverBudget ? 'text-rose-400' : 'text-[#E6EAF2]'
              }`}
            >
              {formatDuration(summary.totalScheduledMinutes)}
            </span>
            {isOverBudget && budgetMinutes !== null && (
              <span className="tabular-nums text-[11px] font-semibold text-rose-400">
                (+{formatDuration(summary.totalScheduledMinutes - budgetMinutes)} over)
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[#94A0B8]">Limit:</span>
            <input
              type="number"
              min="0"
              step="1"
              placeholder="None"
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
              title="Target weekly total hours limit (e.g. 150). Auto-Generate tries to stay within this limit."
              className={`tabular-nums w-16 rounded border bg-[#161A23] px-1.5 py-0.5 text-xs outline-none focus:border-indigo-400 ${
                isOverBudget
                  ? 'border-rose-500/60 text-rose-300'
                  : 'border-[#2A3142] text-[#E6EAF2]'
              }`}
            />
            {weeklyHoursBudget != null && (
              <span className="text-[11px] text-[#94A0B8]">h</span>
            )}
          </div>

          <div className="h-3.5 w-px bg-[#2A3142]" />

          <div className="flex items-center gap-2">
            <span className="text-[#94A0B8]">Contracted:</span>
            <span className="tabular-nums font-semibold text-[#E6EAF2]">
              {formatDuration(summary.totalContractedMinutes)}
            </span>
            <span className={`tabular-nums font-semibold ${deltaColor}`}>
              ({summary.deltaMinutes > 0 ? '+' : ''}
              {formatDuration(summary.deltaMinutes)})
            </span>
          </div>

          <div className="h-3.5 w-px bg-[#2A3142]" />

          {totalAlerts > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSelectedDate(firstAlertDate);
                setActiveView('daily');
              }}
              className="flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
            >
              <AlertTriangle className="h-3 w-3" />
              <span>
                {totalAlerts} coverage {totalAlerts === 1 ? 'alert' : 'alerts'} this week
              </span>
            </button>
          ) : (
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              All coverage rules met
            </span>
          )}
        </div>

        {/* Filters & Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roleFilterId}
            onChange={(e) => setRoleFilterId(e.target.value)}
            className="rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1 text-xs text-[#E6EAF2] outline-none focus:border-indigo-400"
          >
            <option value="all">All Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          {activeView === 'weekly' && (
            <button
              type="button"
              onClick={() => setGroupByRole(!groupByRole)}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                groupByRole
                  ? 'border-indigo-400 bg-indigo-500/15 text-indigo-300'
                  : 'border-[#2A3142] bg-[#161A23] text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Group by Role
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setWhosAvailableState({
                open: true,
                date: activeView === 'daily' ? selectedDate : weekDates[0],
              })
            }
            className="flex items-center gap-1 rounded-md border border-[#2A3142] bg-[#161A23] px-2.5 py-1 text-xs font-medium text-emerald-300 hover:border-emerald-500/40"
          >
            <UserSearch className="h-3.5 w-3.5" />
            Who's Available?
          </button>

          <button
            type="button"
            onClick={() =>
              setShiftModalInitial({
                date: activeView === 'daily' ? selectedDate : weekDates[0],
              })
            }
            className="flex items-center gap-1 rounded-md bg-indigo-500/20 px-2.5 py-1 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/40 hover:bg-indigo-500/30"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Shift
          </button>
        </div>
      </div>

      {/* Main Workspace */}
      <main className="flex flex-1 flex-col overflow-hidden">
        {activeView === 'weekly' ? (
          <WeeklyMatrixView
            onOpenShiftModal={(init) => setShiftModalInitial(init)}
            onOpenWhosAvailable={(date) =>
              setWhosAvailableState({ open: true, date })
            }
            onOpenEmployeeUnavail={(empId) => {
              setStaffDrawerEmpId(empId);
              setStaffDrawerOpen(true);
            }}
            onRequestDropOverride={(pending) => setPendingOverride(pending)}
            onJumpToDayTimeline={(date) => {
              setSelectedDate(date);
              setActiveView('daily');
            }}
          />
        ) : (
          <DailyTimelineView
            onOpenShiftModal={(init) => setShiftModalInitial(init)}
            onOpenWhosAvailable={(date, start, end) =>
              setWhosAvailableState({ open: true, date, start, end })
            }
            onRequestDropOverride={(pending) => setPendingOverride(pending)}
          />
        )}
      </main>

      {/* Drawers */}
      <StaffDrawer
        key={staffDrawerEmpId ?? 'staff-drawer'}
        open={staffDrawerOpen}
        onClose={() => setStaffDrawerOpen(false)}
        initialEmployeeId={staffDrawerEmpId}
      />
      <OperatingHoursDrawer
        open={hoursDrawerOpen}
        onClose={() => setHoursDrawerOpen(false)}
      />
      <CoverageRulesDrawer
        open={rulesDrawerOpen}
        onClose={() => setRulesDrawerOpen(false)}
      />

      {/* Modals */}
      <ShiftModal
        open={Boolean(shiftModalInitial)}
        initial={shiftModalInitial}
        onClose={() => setShiftModalInitial(null)}
      />
      <ConflictOverrideModal
        pending={pendingOverride}
        onCancel={() => setPendingOverride(null)}
      />
      <WhosAvailableModal
        open={whosAvailableState.open}
        date={whosAvailableState.date}
        initialStart={whosAvailableState.start}
        initialEnd={whosAvailableState.end}
        onClose={() => setWhosAvailableState({ open: false, date: null })}
      />
      <CopyWeekModal
        open={copyWeekOpen}
        onClose={() => setCopyWeekOpen(false)}
      />
      <ExportStudioModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
      />
      <AutoGenerateModal
        open={autoGenOpen}
        onClose={() => setAutoGenOpen(false)}
      />
      <BackupModal open={backupOpen} onClose={() => setBackupOpen(false)} />
    </div>
  );
}
