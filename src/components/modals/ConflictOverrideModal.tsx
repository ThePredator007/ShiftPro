import { AlertTriangle } from 'lucide-react';
import type { ShiftConflictItem } from '../../types/schedule';
import { Modal } from '../ui/Primitives';

export interface PendingDropOverride {
  title: string;
  description: string;
  conflicts: ShiftConflictItem[];
  onConfirm: () => void;
}

interface ConflictOverrideModalProps {
  pending: PendingDropOverride | null;
  onCancel: () => void;
}

export function ConflictOverrideModal({
  pending,
  onCancel,
}: ConflictOverrideModalProps) {
  return (
    <Modal
      open={Boolean(pending)}
      onClose={onCancel}
      title={pending?.title ?? 'Conflict Detected'}
      subtitle={pending?.description}
      maxWidthClass="max-w-md"
    >
      {pending && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <div className="mb-2 flex items-center gap-2 font-semibold text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>This placement overlaps restricted time:</span>
            </div>
            <ul className="list-disc space-y-1 pl-5">
              {pending.conflicts.map((c, i) => (
                <li key={i}>{c.message}</li>
              ))}
            </ul>
          </div>

          <p className="text-xs text-[#94A0B8]">
            If you proceed with a <strong>Manager Override</strong>, the shift will be
            scheduled and marked with a visible warning icon so the exception is never missed.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md border border-[#2A3142] px-3.5 py-1.5 text-xs text-[#94A0B8] hover:bg-[#252B3B]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                pending.onConfirm();
                onCancel();
              }}
              className="rounded-md bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-[#0F1117] hover:bg-amber-400"
            >
              Manager Override & Assign
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
