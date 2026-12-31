import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { generateTimeOptions } from '../../engine/time';
import type { MinutesFromMidnight, Role } from '../../types/schedule';

export const ACCENT_COLORS = [
  '#818CF8', // Indigo
  '#38BDF8', // Sky
  '#34D399', // Emerald
  '#FBBF24', // Amber
  '#F472B6', // Pink
  '#A78BFA', // Violet
  '#FB923C', // Orange
  '#2DD4BF', // Teal
  '#94A3B8', // Slate
];

const ALL_TIME_OPTIONS = generateTimeOptions(0, 1440, 15);

export function TimeSelect({
  value,
  onChange,
  min = 0,
  max = 1440,
  disabled = false,
  className = '',
  id,
}: {
  value: MinutesFromMidnight;
  onChange: (mins: MinutesFromMidnight) => void;
  min?: MinutesFromMidnight;
  max?: MinutesFromMidnight;
  disabled?: boolean;
  className?: string;
  id?: string;
}) {
  const options = ALL_TIME_OPTIONS.filter((o) => o.value >= min && o.value <= max);
  return (
    <select
      id={id}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`tabular-nums rounded-md border border-[#2A3142] bg-[#0F1117] px-2.5 py-1.5 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400 disabled:opacity-40 ${className}`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-[#161A23] text-[#E6EAF2]">
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function RoleBadge({
  role,
  compact = false,
}: {
  role: Role;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded font-medium ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
      }`}
      style={{
        backgroundColor: `${role.color}1F`,
        color: role.color,
        border: `1px solid ${role.color}40`,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: role.color }}
      />
      {role.name}
    </span>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  widthClass = 'max-w-xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />
      <div
        className={`relative z-10 flex h-full w-full ${widthClass} flex-col border-l border-[#2A3142] bg-[#161A23] shadow-2xl`}
      >
        <div className="flex items-start justify-between border-b border-[#2A3142] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#E6EAF2]">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#94A0B8]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[#94A0B8] hover:bg-[#252B3B] hover:text-[#E6EAF2]"
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        className={`relative z-10 flex max-h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-xl border border-[#2A3142] bg-[#161A23] shadow-2xl`}
      >
        <div className="flex items-start justify-between border-b border-[#2A3142] px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#E6EAF2]">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#94A0B8]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#94A0B8] hover:bg-[#252B3B] hover:text-[#E6EAF2]"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
