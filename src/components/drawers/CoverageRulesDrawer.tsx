import { useState } from 'react';
import { Edit3, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import {
  WEEKDAYS,
  WEEKDAY_LABELS,
  type CoverageRule,
  type CoverageScope,
  type Weekday,
} from '../../types/schedule';
import { formatTime } from '../../engine/time';
import { Drawer, RoleBadge, TimeSelect } from '../ui/Primitives';

interface CoverageRulesDrawerProps {
  open: boolean;
  onClose: () => void;
}

const WINDOW_OPTIONS = [15, 30, 45, 60, 90, 120, 180];

export function CoverageRulesDrawer({ open, onClose }: CoverageRulesDrawerProps) {
  const {
    coverageRules,
    roles,
    addCoverageRule,
    updateCoverageRule,
    toggleCoverageRule,
    deleteCoverageRule,
  } = useScheduleStore();

  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [days, setDays] = useState<Weekday[]>(['sat', 'sun']);
  const [scopeType, setScopeType] = useState<CoverageScope['type']>('closing');
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [customStart, setCustomStart] = useState(960); // 16:00
  const [customEnd, setCustomEnd] = useState(1110); // 18:30
  const [customUntilClose, setCustomUntilClose] = useState(true);
  const [minHeadcount, setMinHeadcount] = useState(2);
  const [requiredRoleId, setRequiredRoleId] = useState<string>('');
  const [minRoleCount, setMinRoleCount] = useState(1);

  const startNew = () => {
    setEditingId('new');
    setName('');
    setDays(['sat', 'sun']);
    setScopeType('closing');
    setWindowMinutes(60);
    setCustomStart(960);
    setCustomEnd(1110);
    setCustomUntilClose(true);
    setMinHeadcount(2);
    setRequiredRoleId('');
    setMinRoleCount(1);
  };

  const startEdit = (rule: CoverageRule) => {
    setEditingId(rule.id);
    setName(rule.name);
    setDays([...rule.days]);
    setScopeType(rule.scope.type);
    if (rule.scope.type === 'opening' || rule.scope.type === 'closing') {
      setWindowMinutes(rule.scope.windowMinutes);
    } else if (rule.scope.type === 'custom') {
      setCustomStart(rule.scope.startMinutes);
      if (rule.scope.endMinutes === 'close') {
        setCustomUntilClose(true);
      } else {
        setCustomUntilClose(false);
        setCustomEnd(rule.scope.endMinutes);
      }
    }
    setMinHeadcount(rule.minHeadcount);
    setRequiredRoleId(rule.requiredRoleId ?? '');
    setMinRoleCount(rule.minRoleCount ?? 1);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || days.length === 0) return;

    let scope: CoverageScope;
    if (scopeType === 'opening') {
      scope = { type: 'opening', windowMinutes };
    } else if (scopeType === 'closing') {
      scope = { type: 'closing', windowMinutes };
    } else if (scopeType === 'full_day') {
      scope = { type: 'full_day' };
    } else {
      scope = {
        type: 'custom',
        startMinutes: customStart,
        endMinutes: customUntilClose ? 'close' : customEnd,
      };
    }

    const payload: Omit<CoverageRule, 'id'> = {
      name: name.trim(),
      enabled: true,
      days,
      scope,
      minHeadcount: Math.max(1, minHeadcount),
      requiredRoleId: requiredRoleId || undefined,
      minRoleCount: requiredRoleId ? Math.max(1, minRoleCount) : undefined,
    };

    if (editingId === 'new') {
      addCoverageRule(payload);
    } else if (editingId) {
      updateCoverageRule(editingId, payload);
    }
    setEditingId(null);
  };

  const describeScope = (scope: CoverageScope) => {
    switch (scope.type) {
      case 'opening':
        return `Opening (first ${scope.windowMinutes}m)`;
      case 'closing':
        return `Closing (last ${scope.windowMinutes}m)`;
      case 'full_day':
        return 'Full Operating Day';
      case 'custom':
        return `${formatTime(scope.startMinutes)} – ${
          scope.endMinutes === 'close' ? 'Close' : formatTime(scope.endMinutes)
        }`;
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Staffing & Coverage Rules"
      subtitle="Define dynamic minimum headcount and role requirements per day and period."
      widthClass="max-w-xl"
    >
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-[#94A0B8]">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Evaluated in real time across 15-minute intervals</span>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
        >
          <Plus className="h-3.5 w-3.5" />
          New Rule
        </button>
      </div>

      {editingId && (
        <form
          onSubmit={handleSave}
          className="mb-5 space-y-3.5 rounded-xl border border-indigo-500/40 bg-[#1E2330] p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#E6EAF2]">
              {editingId === 'new' ? 'Create Coverage Rule' : 'Edit Coverage Rule'}
            </h3>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="text-xs text-[#94A0B8] hover:text-[#E6EAF2]"
            >
              Cancel
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#94A0B8]">Rule Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Weekend Closing Pair"
              className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-3 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
            />
          </div>

          {/* Applicable Days */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs text-[#94A0B8]">Applicable Days</label>
              <div className="flex gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDays(['mon', 'tue', 'wed', 'thu', 'fri'])}
                  className="text-indigo-300 hover:underline"
                >
                  Mon–Fri
                </button>
                <button
                  type="button"
                  onClick={() => setDays(['sat', 'sun'])}
                  className="text-indigo-300 hover:underline"
                >
                  Sat–Sun
                </button>
                <button
                  type="button"
                  onClick={() => setDays([...WEEKDAYS])}
                  className="text-indigo-300 hover:underline"
                >
                  All
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d) => {
                const active = days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      setDays((prev) =>
                        active ? prev.filter((x) => x !== d) : [...prev, d]
                      )
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      active
                        ? 'bg-indigo-500 text-white'
                        : 'border border-[#2A3142] bg-[#0F1117] text-[#94A0B8]'
                    }`}
                  >
                    {WEEKDAY_LABELS[d]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time Scope */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[#94A0B8]">Time Scope</label>
              <select
                value={scopeType}
                onChange={(e) => setScopeType(e.target.value as CoverageScope['type'])}
                className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2]"
              >
                <option value="opening">Opening (from open time)</option>
                <option value="closing">Closing (until close time)</option>
                <option value="full_day">Full Operating Day</option>
                <option value="custom">Custom Time Range</option>
              </select>
            </div>

            {(scopeType === 'opening' || scopeType === 'closing') && (
              <div>
                <label className="mb-1 block text-xs text-[#94A0B8]">
                  {scopeType === 'opening' ? 'Opening Window' : 'Closing Window'}
                </label>
                <select
                  value={windowMinutes}
                  onChange={(e) => setWindowMinutes(Number(e.target.value))}
                  className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2]"
                >
                  {WINDOW_OPTIONS.map((w) => (
                    <option key={w} value={w}>
                      {w} minutes
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {scopeType === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#2A3142] bg-[#0F1117] p-2.5">
              <TimeSelect value={customStart} onChange={setCustomStart} max={1425} />
              <span className="text-xs text-[#94A0B8]">to</span>
              {!customUntilClose ? (
                <TimeSelect
                  value={customEnd}
                  onChange={setCustomEnd}
                  min={customStart + 15}
                />
              ) : (
                <span className="rounded bg-indigo-500/15 px-2 py-1 text-xs font-medium text-indigo-300">
                  Store Close
                </span>
              )}
              <label className="ml-auto flex items-center gap-1.5 text-xs text-[#94A0B8]">
                <input
                  type="checkbox"
                  checked={customUntilClose}
                  onChange={(e) => setCustomUntilClose(e.target.checked)}
                  className="accent-indigo-500"
                />
                Until Close
              </label>
            </div>
          )}

          {/* Headcount & Optional Role */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-[#94A0B8]">Min Headcount</label>
              <input
                type="number"
                min={1}
                max={20}
                value={minHeadcount}
                onChange={(e) => setMinHeadcount(Number(e.target.value))}
                className="tabular-nums w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#94A0B8]">
                Required Role (Optional)
              </label>
              <select
                value={requiredRoleId}
                onChange={(e) => setRequiredRoleId(e.target.value)}
                className="w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2]"
              >
                <option value="">Any role</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            {requiredRoleId && (
              <div>
                <label className="mb-1 block text-xs text-[#94A0B8]">Min of Role</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={minRoleCount}
                  onChange={(e) => setMinRoleCount(Number(e.target.value))}
                  className="tabular-nums w-full rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2]"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="rounded-md border border-[#2A3142] px-3 py-1.5 text-xs text-[#94A0B8] hover:bg-[#252B3B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Save Rule
            </button>
          </div>
        </form>
      )}

      {/* Existing Rules */}
      <div className="space-y-2.5">
        {coverageRules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#2A3142] p-6 text-center text-xs text-[#94A0B8]">
            No coverage rules configured yet. Add a rule to automatically flag understaffed opening, closing, or peak periods.
          </div>
        ) : (
          coverageRules.map((rule) => {
            const role = roles.find((r) => r.id === rule.requiredRoleId);
            return (
              <div
                key={rule.id}
                className={`rounded-xl border border-[#2A3142] bg-[#1E2330] p-3.5 transition ${
                  rule.enabled ? '' : 'opacity-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => toggleCoverageRule(rule.id)}
                        className="h-3.5 w-3.5 accent-indigo-500"
                        title="Toggle rule"
                      />
                      <span className="text-sm font-medium text-[#E6EAF2]">
                        {rule.name}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#94A0B8]">
                      <span className="rounded bg-[#0F1117] px-2 py-0.5 text-[#E6EAF2]">
                        {describeScope(rule.scope)}
                      </span>
                      <span>Min {rule.minHeadcount} staff</span>
                      {role && (
                        <span className="flex items-center gap-1">
                          • ≥{rule.minRoleCount ?? 1} <RoleBadge role={role} compact />
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {WEEKDAYS.filter((d) => rule.days.includes(d)).map((d) => (
                        <span
                          key={d}
                          className="rounded bg-[#0F1117] px-1.5 py-0.5 text-[10px] font-medium text-[#94A0B8]"
                        >
                          {WEEKDAY_LABELS[d]}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(rule)}
                      className="rounded p-1.5 text-[#94A0B8] hover:bg-[#252B3B] hover:text-[#E6EAF2]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCoverageRule(rule.id)}
                      className="rounded p-1.5 text-[#94A0B8] hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Drawer>
  );
}
