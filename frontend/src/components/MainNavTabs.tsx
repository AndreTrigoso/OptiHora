import React from 'react';
import { CalendarRange, Network } from 'lucide-react';

export type MainTab = 'schedule' | 'malla';

interface MainNavTabsProps {
  activeTab: MainTab;
  onChange: (tab: MainTab) => void;
}

export const MainNavTabs: React.FC<MainNavTabsProps> = ({ activeTab, onChange }) => {
  return (
    <nav
      aria-label="Navegación principal"
      className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-[#F5F6F8] p-1"
    >
      <button
        type="button"
        onClick={() => onChange('schedule')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
          activeTab === 'schedule'
            ? 'bg-white text-[#F26522] shadow-sm ring-1 ring-gray-200/80'
            : 'text-[#4B5563] hover:text-[#111827]'
        }`}
      >
        <CalendarRange className="h-3.5 w-3.5" />
        Armar Horario
      </button>
      <button
        type="button"
        onClick={() => onChange('malla')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
          activeTab === 'malla'
            ? 'bg-white text-[#F26522] shadow-sm ring-1 ring-gray-200/80'
            : 'text-[#4B5563] hover:text-[#111827]'
        }`}
      >
        <Network className="h-3.5 w-3.5" />
        Mi Malla
      </button>
    </nav>
  );
};
