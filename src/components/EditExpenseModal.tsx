import { useState, useEffect } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Category, Expense } from '../types';
import { parseAmount } from '../utils/format';
import { CategorySelect } from './CategorySelect';

interface EditExpenseModalProps {
  expense: Expense | null;
  onClose: () => void;
  onSave: (id: number, updates: { name: string; amount: number; category: Category; date: string }) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

export function EditExpenseModal({ expense, onClose, onSave, onDelete }: EditExpenseModalProps) {
  const [name, setName] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [category, setCategory] = useState<Category>('Food');
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (expense) {
      setName(expense.name);
      setAmountRaw(String(expense.amount));
      setCategory(expense.category);
      setDate(expense.date);
    }
  }, [expense]);

  if (!expense || expense.id === undefined) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseAmount(amountRaw);
    if (!name.trim() || amount <= 0 || !date) return;
    setSaving(true);
    try {
      await onSave(expense.id!, {
        name: name.trim(),
        amount,
        category,
        date,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await onDelete(expense.id!);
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
          <h2 className="text-[17px] font-semibold text-[#F5F5F5]">Edit Expense</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-[#8A8A8A] hover:text-white active:bg-[#262626]"
          >
            <X size={20} strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
              Product Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-12 px-4 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] placeholder-[#525252] focus:outline-none focus:border-[#10B981]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
                Price
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8A8A8A] font-semibold">
                  ₹
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountRaw}
                  onChange={(e) => setAmountRaw(e.target.value)}
                  className="w-full h-12 pl-8 pr-4 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] font-semibold tabular focus:outline-none focus:border-[#10B981]"
                  required
                />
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
          </div>

          <div>
            <label
              htmlFor="edit-expense-category"
              className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5"
            >
              Category
            </label>
            <CategorySelect
              id="edit-expense-category"
              value={category}
              onChange={setCategory}
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              aria-label="Delete expense"
              className="h-12 px-4 rounded-xl bg-[#1F1212] border border-[#3F1D1D] text-[#EF4444] flex items-center justify-center gap-1.5 text-[14px] font-medium active:scale-[0.98] disabled:opacity-50"
            >
              <Trash2 size={17} strokeWidth={1.75} />
              <span>Delete</span>
            </button>

            <button
              type="submit"
              disabled={saving || !name.trim() || parseAmount(amountRaw) <= 0}
              className="flex-1 h-12 rounded-xl bg-[#10B981] text-[#052E1E] font-semibold text-[15px] active:scale-[0.98] disabled:opacity-40"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
