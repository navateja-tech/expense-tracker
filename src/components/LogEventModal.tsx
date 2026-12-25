import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Product, ProductEventType } from '../types';
import { EVENT_COLORS, EVENT_LABELS } from '../utils/constants';

interface LogEventModalProps {
  open: boolean;
  products: Product[];
  defaultDate: string;
  defaultProductId?: number;
  defaultType?: ProductEventType;
  title?: string;
  onClose: () => void;
  onSubmit: (payload: {
    productId: number;
    type: ProductEventType;
    date: string;
    note?: string;
  }) => Promise<void>;
}

const EVENT_TYPES: ProductEventType[] = [
  'bought',
  'started',
  'paused',
  'resumed',
  'finished',
  'note',
];

export function LogEventModal({
  open,
  products,
  defaultDate,
  defaultProductId,
  defaultType = 'note',
  title = 'Log Event',
  onClose,
  onSubmit,
}: LogEventModalProps) {
  const [productId, setProductId] = useState<number>(defaultProductId || 0);
  const [type, setType] = useState<ProductEventType>(defaultType);
  const [date, setDate] = useState(defaultDate);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setProductId(defaultProductId || products[0]?.id || 0);
      setType(defaultType);
      setDate(defaultDate);
      setNote('');
    }
  }, [open, defaultProductId, defaultType, defaultDate, products]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || !date) return;
    setSaving(true);
    try {
      await onSubmit({
        productId,
        type,
        date,
        note: note.trim() || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] rounded-t-3xl bg-[#141414] border-t border-x border-[#262626] p-5 pb-8 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-[#333333] rounded-full mx-auto mb-4" />

        <div className="flex items-center justify-between mb-5">
          <h2 className="text-[17px] font-semibold text-[#F5F5F5]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-[#8A8A8A] hover:text-white active:bg-[#262626]"
          >
            <X size={20} strokeWidth={1.75} />
          </button>
        </div>

        {products.length === 0 ? (
          <div className="py-6 text-center text-[14px] text-[#8A8A8A]">
            Track a product from the Home tab first to log timeline events.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
                Product
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(Number(e.target.value))}
                disabled={defaultProductId !== undefined}
                className="w-full h-12 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] focus:outline-none focus:border-[#10B981] disabled:opacity-70"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
                Event Type
              </label>
              <div className="grid grid-cols-3 gap-2">
                {EVENT_TYPES.map((t) => {
                  const selected = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`h-10 rounded-xl border text-[12px] font-medium flex items-center justify-center gap-1.5 transition-all ${
                        selected
                          ? 'bg-[#1F1F1F] border-[#10B981] text-[#F5F5F5]'
                          : 'bg-[#0A0A0A] border-[#262626] text-[#8A8A8A]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: EVENT_COLORS[t] }}
                      />
                      <span>{EVENT_LABELS[t]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-12 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] tabular focus:outline-none focus:border-[#10B981]"
                required
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
                Note (Optional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Almost empty, paused while travelling"
                className="w-full h-12 px-4 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] placeholder-[#525252] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <button
              type="submit"
              disabled={saving || !productId}
              className="w-full h-12 rounded-xl bg-[#10B981] text-[#052E1E] font-semibold text-[15px] active:scale-[0.98] disabled:opacity-40"
            >
              Save Event
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
