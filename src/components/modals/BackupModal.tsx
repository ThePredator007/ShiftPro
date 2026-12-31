import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useScheduleStore } from '../../store/useScheduleStore';
import { formatLocalISODate } from '../../data/seed';
import { Modal } from '../ui/Primitives';

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
}

export function BackupModal({ open, onClose }: BackupModalProps) {
  const {
    storeName,
    setStoreName,
    exportJSON,
    importJSON,
    loadDemoData,
    clearWorkspace,
  } = useScheduleStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const handleDownloadBackup = () => {
    const json = exportJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiftpro-backup-${formatLocalISODate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ type: 'ok', text: 'Backup JSON downloaded successfully.' });
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importJSON(text);
    if (res.ok) {
      setStatus({ type: 'ok', text: 'Workspace restored from backup JSON.' });
    } else {
      setStatus({ type: 'err', text: res.error ?? 'Failed to import JSON.' });
    }
    e.target.value = '';
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Workspace Settings & JSON Backup"
      subtitle="All data persists locally in your browser's IndexedDB. Export JSON backups anytime."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-5">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#94A0B8]">
            Store / Team Name (appears on exported rotas)
          </label>
          <input
            type="text"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            className="w-full rounded-lg border border-[#2A3142] bg-[#0F1117] px-3 py-2 text-sm text-[#E6EAF2] outline-none focus:border-indigo-400"
          />
        </div>

        <div className="space-y-2 rounded-xl border border-[#2A3142] bg-[#0F1117] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6EAF2]">
            <Database className="h-4 w-4 text-indigo-400" />
            <span>JSON Backup & Restore</span>
          </div>
          <p className="text-[11px] text-[#94A0B8]">
            Includes all staff, roles, operating hours, overrides, coverage rules, unavailability, and shifts.
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-400"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#1E2330] px-3 py-2 text-xs font-medium text-[#E6EAF2] hover:bg-[#252B3B]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleFileImport}
              className="hidden"
            />
          </div>
        </div>

        {status && (
          <div
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${
              status.type === 'ok'
                ? 'border border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                : 'border border-rose-500/40 bg-rose-500/12 text-rose-300'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{status.text}</span>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#2A3142] pt-3">
          <button
            type="button"
            onClick={() => {
              loadDemoData();
              setStatus({ type: 'ok', text: 'Sample store data reloaded for this week.' });
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#2A3142] px-3 py-1.5 text-xs text-[#94A0B8] hover:bg-[#252B3B] hover:text-[#E6EAF2]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Load Sample Data
          </button>

          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  'Clear all employees, shifts, unavailability, and rules from this workspace?'
                )
              ) {
                clearWorkspace();
                setStatus({ type: 'ok', text: 'Workspace cleared.' });
              }
            }}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/35 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Workspace
          </button>
        </div>
      </div>
    </Modal>
  );
}
