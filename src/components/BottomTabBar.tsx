import { BarChart2, CalendarDays, Receipt } from 'lucide-react';
import type { TabId } from '../types';

interface BottomTabBarProps {
  activeTab: TabId;
  onChange: (tab: TabId) => void;
}

const TABS: Array<{ id: TabId; label: string; icon: typeof Receipt }> = [
  { id: 'home', label: 'Home', icon: Receipt },
  { id: 'analysis', label: 'Analysis', icon: BarChart2 },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
];

export function BottomTabBar({ activeTab, onChange }: BottomTabBarProps) {
  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 frosted-bar border-t border-[#262626] pb-safe"
    >
      <div className="grid grid-cols-3 h-[60px] px-2">
        {TABS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-current={isActive ? 'page' : undefined}
              className="relative flex flex-col items-center justify-center gap-1 min-h-[44px] rounded-xl transition-colors active:scale-95"
            >
              <Icon
                size={21}
                strokeWidth={isActive ? 2.1 : 1.75}
                className={isActive ? 'text-[#10B981]' : 'text-[#8A8A8A]'}
              />
              <span
                className={`text-[11px] font-medium leading-none tracking-tight ${
                  isActive ? 'text-[#10B981]' : 'text-[#8A8A8A]'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
