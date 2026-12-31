import { useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  Coffee,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Moon,
  Sun,
} from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import {
  WEEKDAY_LABELS,
  type ExportOptions,
} from '../../types/schedule';
import {
  formatDayHeaderDate,
  formatDuration,
  formatTime,
  formatWeekRangeLabel,
  getShiftDurationMinutes,
  getWeekDates,
  getWeekdayFromISO,
  qualifiesForBreak,
  resolveOperatingHours,
} from '../../engine/time';
import { resolveUnavailabilityForDate } from '../../engine/conflicts';
import { computeEmployeeWeekHours, computeWeeklySummary } from '../../engine/hours';
import { Modal } from '../ui/Primitives';

interface ExportStudioModalProps {
  open: boolean;
  onClose: () => void;
}

function PrintableRotaSheet({
  options,
}: {
  options: ExportOptions;
}) {
  const {
    storeName,
    weekStart,
    employees,
    roles,
    operatingHours,
    unavailability,
    shifts,
  } = useScheduleStore();

  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);
  const weekDateSet = useMemo(() => new Set(weekDates), [weekDates]);
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  const activeEmployees = useMemo(() => {
    const withShifts = new Set(
      shifts.filter((s) => weekDateSet.has(s.date)).map((s) => s.employeeId)
    );
    return employees.filter((e) => !e.archived || withShifts.has(e.id));
  }, [employees, shifts, weekDateSet]);

  const summary = useMemo(
    () => computeWeeklySummary(employees, weekDates, shifts),
    [employees, weekDates, shifts]
  );

  const isDark = options.theme === 'dark';

  const bg = isDark ? '#0F1117' : '#FFFFFF';
  const surface = isDark ? '#161A23' : '#F8FAFC';
  const card = isDark ? '#1E2330' : '#FFFFFF';
  const border = isDark ? '#2A3142' : '#CBD5E1';
  const textPrimary = isDark ? '#E6EAF2' : '#0F172A';
  const textSecondary = isDark ? '#94A0B8' : '#475569';

  return (
    <div
      style={{
        width: '1240px',
        backgroundColor: bg,
        color: textPrimary,
        padding: '28px',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          marginBottom: '18px',
          paddingBottom: '14px',
          borderBottom: `1px solid ${border}`,
        }}
      >
        <div>
          <div
            style={{
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: textPrimary,
            }}
          >
            {storeName} — Weekly Staff Rota
          </div>
          <div style={{ fontSize: '13px', color: textSecondary, marginTop: '3px' }}>
            Week of {formatWeekRangeLabel(weekStart)}
          </div>
        </div>
        {options.showDailyTotals && (
          <div style={{ textAlign: 'right', fontSize: '12px', color: textSecondary }}>
            <div>
              Total Scheduled:{' '}
              <strong style={{ color: textPrimary }}>
                {formatDuration(summary.totalScheduledMinutes)}
              </strong>
            </div>
            {options.showContractedHours && (
              <div style={{ marginTop: '2px' }}>
                Total Contracted:{' '}
                <strong style={{ color: textPrimary }}>
                  {formatDuration(summary.totalContractedMinutes)}
                </strong>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Table */}
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          tableLayout: 'fixed',
          border: `1px solid ${border}`,
        }}
      >
        <thead>
          <tr style={{ backgroundColor: surface }}>
            <th
              style={{
                width: '190px',
                padding: '10px 12px',
                textAlign: 'left',
                fontSize: '11px',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: textSecondary,
                borderRight: `1px solid ${border}`,
                borderBottom: `1px solid ${border}`,
              }}
            >
              Staff Member
            </th>
            {weekDates.map((date) => {
              const wd = getWeekdayFromISO(date);
              const { config } = resolveOperatingHours(date, operatingHours);
              return (
                <th
                  key={date}
                  style={{
                    padding: '10px 8px',
                    textAlign: 'left',
                    borderRight: `1px solid ${border}`,
                    borderBottom: `1px solid ${border}`,
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: textPrimary }}>
                    {WEEKDAY_LABELS[wd]} {formatDayHeaderDate(date)}
                  </div>
                  <div style={{ fontSize: '10px', color: textSecondary, marginTop: '2px' }}>
                    {config.isClosed
                      ? 'Closed'
                      : `${formatTime(config.openMinutes)}–${formatTime(config.closeMinutes)}`}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {activeEmployees.map((emp) => {
            const hrs = computeEmployeeWeekHours(emp, weekDates, shifts);
            const empRoles = emp.roleIds
              .map((rid) => roleMap.get(rid)?.name)
              .filter(Boolean)
              .join(' • ');

            return (
              <tr key={emp.id}>
                <td
                  style={{
                    padding: '10px 12px',
                    verticalAlign: 'top',
                    backgroundColor: surface,
                    borderRight: `1px solid ${border}`,
                    borderBottom: `1px solid ${border}`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '9999px',
                        backgroundColor: emp.colorAccent,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontSize: '13px', fontWeight: 600, color: textPrimary }}>
                      {emp.fullName}
                    </span>
                  </div>
                  {empRoles && (
                    <div
                      style={{
                        fontSize: '10px',
                        color: textSecondary,
                        marginTop: '3px',
                      }}
                    >
                      {empRoles}
                    </div>
                  )}
                  {options.showContractedHours && (
                    <div
                      style={{
                        marginTop: '6px',
                        fontSize: '11px',
                        fontWeight: 600,
                        color:
                          hrs.status === 'over'
                            ? isDark
                              ? '#F87171'
                              : '#DC2626'
                            : hrs.status === 'exact'
                              ? isDark
                                ? '#34D399'
                                : '#059669'
                              : textSecondary,
                      }}
                    >
                      {formatDuration(hrs.assignedMinutes)} /{' '}
                      {formatDuration(hrs.contractedMinutes)}
                    </div>
                  )}
                </td>

                {weekDates.map((date) => {
                  const cellShifts = shifts
                    .filter((s) => s.employeeId === emp.id && s.date === date)
                    .sort((a, b) => a.startMinutes - b.startMinutes);
                  const unavail = options.showUnavailabilityBlocks
                    ? resolveUnavailabilityForDate(emp.id, date, unavailability)
                    : [];

                  return (
                    <td
                      key={date}
                      style={{
                        padding: '6px',
                        verticalAlign: 'top',
                        borderRight: `1px solid ${border}`,
                        borderBottom: `1px solid ${border}`,
                        backgroundColor: bg,
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {unavail.map((u) => (
                          <div
                            key={u.ruleId}
                            className={isDark ? 'unavail-hatch' : 'unavail-hatch-light'}
                            style={{
                              borderRadius: '5px',
                              padding: '3px 6px',
                              fontSize: '10px',
                              color: isDark ? '#FDA4AF' : '#B91C1C',
                            }}
                          >
                            {u.allDay
                              ? 'Unavailable'
                              : `${formatTime(u.startMinutes)}–${formatTime(u.endMinutes)}`}
                            {options.showUnavailabilityReasons && u.reason
                              ? ` (${u.reason})`
                              : ''}
                          </div>
                        ))}

                        {cellShifts.map((sh) => {
                          const dur = getShiftDurationMinutes(sh);
                          const hasBreak = qualifiesForBreak(sh);
                          return (
                            <div
                              key={sh.id}
                              style={{
                                backgroundColor: card,
                                borderTop: `1px solid ${border}`,
                                borderRight: `1px solid ${border}`,
                                borderBottom: `1px solid ${border}`,
                                borderLeft: `3px solid ${emp.colorAccent}`,
                                borderRadius: '6px',
                                padding: '6px 7px',
                              }}
                            >
                              <div
                                style={{
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  color: textPrimary,
                                }}
                              >
                                {formatTime(sh.startMinutes)}–{formatTime(sh.endMinutes)}
                              </div>
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  marginTop: '3px',
                                  fontSize: '10px',
                                  color: textSecondary,
                                }}
                              >
                                <span>{formatDuration(dur)}</span>
                                {options.showBreakBadges && hasBreak && (
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      padding: '1px 5px',
                                      borderRadius: '4px',
                                      fontSize: '9px',
                                      fontWeight: 600,
                                      backgroundColor: isDark
                                        ? 'rgba(20, 184, 166, 0.14)'
                                        : '#CCFBF1',
                                      color: isDark ? '#5EEAD4' : '#0F766E',
                                    }}
                                  >
                                    <Coffee style={{ width: '9px', height: '9px' }} />
                                    20m break
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {cellShifts.length === 0 && unavail.length === 0 && (
                          <div
                            style={{
                              padding: '10px 4px',
                              textAlign: 'center',
                              fontSize: '11px',
                              color: isDark ? '#334155' : '#CBD5E1',
                            }}
                          >
                            —
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>

        {options.showDailyTotals && (
          <tfoot>
            <tr style={{ backgroundColor: surface }}>
              <td
                style={{
                  padding: '8px 12px',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: textSecondary,
                  borderRight: `1px solid ${border}`,
                }}
              >
                Daily Total Hours
              </td>
              {weekDates.map((date) => (
                <td
                  key={date}
                  style={{
                    padding: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: textPrimary,
                    borderRight: `1px solid ${border}`,
                  }}
                >
                  {formatDuration(summary.dailyTotals[date] ?? 0)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>

      <div
        style={{
          marginTop: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '10px',
          color: textSecondary,
        }}
      >
        <span>
          {options.showBreakBadges
            ? 'Note: Shifts strictly over 6 hours include a 20-minute operational break (non-deducting).'
            : ''}
        </span>
        <span>Generated with ShiftPro</span>
      </div>
    </div>
  );
}

export function ExportStudioModal({ open, onClose }: ExportStudioModalProps) {
  const { weekStart } = useScheduleStore();
  const captureRef = useRef<HTMLDivElement | null>(null);
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);

  const [options, setOptions] = useState<ExportOptions>({
    theme: 'light',
    showContractedHours: false,
    showBreakBadges: true,
    showUnavailabilityBlocks: false,
    showUnavailabilityReasons: false,
    showDailyTotals: true,
  });

  const captureToDataUrl = async (): Promise<string> => {
    const baseOpts = {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: options.theme === 'dark' ? '#0F1117' : '#FFFFFF',
    };
    try {
      return await toPng(captureRef.current!, baseOpts);
    } catch {
      // Fallback for offline file:// contexts where external stylesheet font embedding is blocked by CORS
      return await toPng(captureRef.current!, { ...baseOpts, skipFonts: true });
    }
  };

  const handleExportPNG = async () => {
    if (!captureRef.current) return;
    setExporting('png');
    try {
      const dataUrl = await captureToDataUrl();
      const link = document.createElement('a');
      link.download = `rota-${weekStart}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setExporting(null);
    }
  };

  const handleExportPDF = async () => {
    if (!captureRef.current) return;
    setExporting('pdf');
    try {
      const dataUrl = await captureToDataUrl();

      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });

      const pageW = pdf.internal.pageSize.getWidth(); // 297mm
      const pageH = pdf.internal.pageSize.getHeight(); // 210mm
      const margin = 8;

      const imgProps = pdf.getImageProperties(dataUrl);
      const maxW = pageW - margin * 2;
      const maxH = pageH - margin * 2;
      const ratio = Math.min(maxW / imgProps.width, maxH / imgProps.height);
      const renderW = imgProps.width * ratio;
      const renderH = imgProps.height * ratio;
      const offsetX = (pageW - renderW) / 2;
      const offsetY = (pageH - renderH) / 2;

      if (options.theme === 'dark') {
        pdf.setFillColor(15, 17, 23);
        pdf.rect(0, 0, pageW, pageH, 'F');
      }

      pdf.addImage(dataUrl, 'PNG', offsetX, offsetY, renderW, renderH);
      pdf.save(`rota-${weekStart}.pdf`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export Weekly Rota (PNG & PDF)"
      subtitle="Customize theme and hide internal manager details before sharing with your team."
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2A3142] bg-[#0F1117] p-3.5">
          {/* Theme Switch */}
          <div className="flex items-center gap-1 rounded-lg border border-[#2A3142] bg-[#161A23] p-1">
            <button
              type="button"
              onClick={() => setOptions((o) => ({ ...o, theme: 'light' }))}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                options.theme === 'light'
                  ? 'bg-indigo-500 text-white'
                  : 'text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Print Light
            </button>
            <button
              type="button"
              onClick={() => setOptions((o) => ({ ...o, theme: 'dark' }))}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                options.theme === 'dark'
                  ? 'bg-indigo-500 text-white'
                  : 'text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark Mode
            </button>
          </div>

          {/* Privacy & Operational Toggles */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#E6EAF2]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={options.showBreakBadges}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, showBreakBadges: e.target.checked }))
                }
                className="accent-indigo-500"
              />
              20m break pills
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={options.showContractedHours}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, showContractedHours: e.target.checked }))
                }
                className="accent-indigo-500"
              />
              Contracted hours
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={options.showDailyTotals}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, showDailyTotals: e.target.checked }))
                }
                className="accent-indigo-500"
              />
              Daily totals
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={options.showUnavailabilityBlocks}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    showUnavailabilityBlocks: e.target.checked,
                    showUnavailabilityReasons: e.target.checked
                      ? o.showUnavailabilityReasons
                      : false,
                  }))
                }
                className="accent-indigo-500"
              />
              Unavailability
            </label>
            {options.showUnavailabilityBlocks && (
              <label className="flex cursor-pointer items-center gap-1.5 text-amber-300">
                <input
                  type="checkbox"
                  checked={options.showUnavailabilityReasons}
                  onChange={(e) =>
                    setOptions((o) => ({
                      ...o,
                      showUnavailabilityReasons: e.target.checked,
                    }))
                  }
                  className="accent-amber-500"
                />
                Include private notes
              </label>
            )}
          </div>
        </div>

        {/* Scaled Live Preview */}
        <div className="max-h-[52vh] overflow-auto rounded-xl border border-[#2A3142] bg-[#0B0D12] p-4">
          <div
            className="origin-top-left"
            style={{
              transform: 'scale(0.72)',
              width: '1240px',
              marginBottom: '-24%',
            }}
          >
            <div ref={captureRef} className="inline-block overflow-hidden rounded-lg">
              <PrintableRotaSheet options={options} />
            </div>
          </div>
        </div>

        {/* Download Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A3142] pt-3">
          <span className="text-xs text-[#94A0B8]">
            PNG exports at 2× Retina resolution for crisp WhatsApp/chat sharing. PDF fits single A4 Landscape.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportPNG}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-500/45 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
            >
              {exporting === 'png' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImageIcon className="h-3.5 w-3.5" />
              )}
              Download PNG
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportPDF}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
            >
              {exporting === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              <Download className="h-3.5 w-3.5" />
              Download Landscape PDF
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
