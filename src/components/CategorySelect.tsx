import { ChevronDown } from 'lucide-react';
import type { Category } from '../types';
import { CATEGORIES, CATEGORY_COLORS, CATEGORY_LABELS } from '../utils/constants';

interface CategorySelectProps {
  id?: string;
  value: Category;
  onChange: (value: Category) => void;
}

export function CategorySelect({ id, value, onChange }: CategorySelectProps) {
  const color = CATEGORY_COLORS[value] ?? '#71717A';
  const label = CATEGORY_LABELS[value] ?? value;

  return (
    <div className="relative">
      {/* Visual trigger matching the dark-mode design system */}
      <div className="w-full h-12 px-4 rounded-2xl bg-[#0A0A0A] border border-[#262626] flex items-center justify-between gap-3 pointer-events-none">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: color }}
          />
          <span className="text-[15px] font-medium text-[#F5F5F5] truncate">
            {label}
          </span>
        </div>
        <ChevronDown size={18} strokeWidth={1.75} className="text-[#8A8A8A] shrink-0" />
      </div>

      {/* Native select layered on top for crisp iOS Safari picker UX */}
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as Category)}
        aria-label="Category"
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {CATEGORIES.map((cat) => (
          <option key={cat} value={cat} className="bg-[#141414] text-[#F5F5F5]">
            {CATEGORY_LABELS[cat]}
          </option>
        ))}
      </select>
    </div>
  );
}
