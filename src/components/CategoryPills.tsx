import type { Category } from '../types';
import { CATEGORIES, CATEGORY_COLORS } from '../utils/constants';

type CategoryOrAll = Category | 'All';

interface CategoryPillsProps<T extends CategoryOrAll> {
  value: T;
  onChange: (value: T) => void;
  includeAll?: boolean;
  showDots?: boolean;
}

export function CategoryPills<T extends CategoryOrAll>({
  value,
  onChange,
  includeAll = false,
  showDots = false,
}: CategoryPillsProps<T>) {
  const items = (includeAll ? ['All', ...CATEGORIES] : CATEGORIES) as T[];

  return (
    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 -mx-1 px-1">
      {items.map((item) => {
        const selected = value === item;
        const dotColor = item !== 'All' ? CATEGORY_COLORS[item as Category] : undefined;

        return (
          <button
            key={item}
            type="button"
            onClick={() => onChange(item)}
            className={`shrink-0 inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full text-[13px] font-medium border transition-all active:scale-95 ${
              selected
                ? 'bg-[#10B981] text-[#052E1E] border-[#10B981] font-semibold'
                : 'bg-[#1A1A1A] text-[#D4D4D4] border-[#262626] hover:border-[#3A3A3A]'
            }`}
          >
            {showDots && dotColor && (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: selected ? '#052E1E' : dotColor }}
              />
            )}
            <span>{item}</span>
          </button>
        );
      })}
    </div>
  );
}
