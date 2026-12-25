import { CheckCircle2, Info, Undo2 } from 'lucide-react';

interface ToastProps {
  message: string | null;
  tone?: 'success' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

export function Toast({ message, tone = 'success', actionLabel, onAction }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[82px] left-1/2 -translate-x-1/2 z-50 w-max max-w-[92vw] animate-slide-up"
    >
      <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#1C1C1E] border border-[#2E2E30] shadow-xl shadow-black/40 text-[13px] font-medium text-[#F5F5F5]">
        {tone === 'success' ? (
          <CheckCircle2 size={16} strokeWidth={2} className="text-[#10B981] shrink-0" />
        ) : (
          <Info size={16} strokeWidth={2} className="text-[#3B82F6] shrink-0" />
        )}
        <span className="truncate">{message}</span>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center gap-1 ml-1 pl-2.5 border-l border-[#333333] text-[#10B981] font-semibold text-[12px] shrink-0 active:opacity-70"
          >
            <Undo2 size={13} strokeWidth={2.2} />
            <span>{actionLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
