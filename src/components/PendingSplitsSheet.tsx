import { Check, X } from 'lucide-react';
import type { Expense } from '../types';
import { formatShortDate } from '../utils/date';
import { formatINR } from '../utils/format';

interface PendingSplitsSheetProps {
  open: boolean;
  onClose: () => void;
  items: Expense[];
  onMarkRepaid: (id: number) => Promise<void>;
}

export function PendingSplitsSheet({
  open,
  onClose,
  items,
  onMarkRepaid,
}: PendingSplitsSheetProps) {
  if (!open) return null;

  const totalPending = items.reduce((s, e) => s + e.amount, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pending Reimbursements"
        className="w-full max-w-[430px] max-h-[80dvh] flex flex-col rounded-t-[28px] bg-[#141414] border-t border-x border-[#262626] animate-slide-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-3 border-b border-[#262626] shrink-0">
          <div className="w-10 h-1 bg-[#333333] rounded-full mx-auto mb-3" />
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[17px] font-semibold text-[#F5F5F5]">
                Pending Splits
              </h2>
              <p className="text-[12px] text-[#8A8A8A] tabular">
                {formatINR(totalPending)} owed across {items.length}{' '}
                {items.length === 1 ? 'item' : 'items'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-[#8A8A8A] hover:text-white active:bg-[#262626]"
            >
              <X size={20} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 pb-8 pb-safe">
          {items.length === 0 ? (
            <p className="py-8 text-center text-[14px] text-[#737373]">
              All caught up — no pending reimbursements.
            </p>
          ) : (
            <div className="divide-y divide-[#262626]">
              {items.map((exp) => (
                <div
                  key={exp.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#F5F5F5] truncate">
                      {exp.name}
                    </p>
                    <p className="text-[12px] text-[#8A8A8A]">
                      {exp.personName || 'Someone'} • {formatShortDate(exp.date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-[14px] font-bold text-[#F5F5F5] tabular">
                      {formatINR(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => exp.id !== undefined && onMarkRepaid(exp.id)}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl bg-[#10B981]/15 text-[#10B981] text-[12px] font-semibold active:scale-95"
                    >
                      <Check size={13} strokeWidth={2.5} />
                      <span>Mark Repaid</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
