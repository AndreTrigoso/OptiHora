import React, { useRef, useState } from 'react';
import {
  CalendarPlus,
  Cpu,
  Download,
  FileJson,
  GraduationCap,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { MainNavTabs, type MainTab } from './MainNavTabs';

interface TopBarProps {
  activeTab: MainTab;
  onTabChange: (tab: MainTab) => void;
  canExportIcs: boolean;
  showScheduleActions?: boolean;
  onGoHome: () => void;
  onOpenWizard: () => void;
  onOpenImportUlima: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onExportIcs: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  canExportIcs,
  showScheduleActions = true,
  onGoHome,
  onOpenWizard,
  onOpenImportUlima,
  onExportJson,
  onImportJson,
  onExportIcs,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [jsonMenuOpen, setJsonMenuOpen] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJson(file);
    }
    e.target.value = '';
    setJsonMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={onGoHome}
            title="Volver a la pantalla de inicio"
            className="flex items-center gap-2.5 text-left transition hover:opacity-85"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F26522] text-white shadow-sm">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-lg font-extrabold tracking-tight text-[#111827]">
                  Opti<span className="text-[#F26522]">Hora</span>
                </h1>
                <span className="hidden rounded-md border border-[#FFD6BF] bg-[#FFF4ED] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#D95314] sm:inline-block">
                  ULima
                </span>
              </div>
              <p className="text-[11px] text-[#4B5563]">
                Optimizador de Horarios
              </p>
            </div>
          </button>

          <div className="hidden h-7 w-px bg-gray-200 sm:block" />

          <MainNavTabs activeTab={activeTab} onChange={onTabChange} />
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenImportUlima}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFD6BF] bg-[#FFF4ED] px-3 py-2 text-xs font-bold text-[#D95314] transition hover:border-[#F26522] hover:bg-[#FFE8D9] active:scale-[0.98]"
          >
            <GraduationCap className="h-3.5 w-3.5 text-[#F26522]" />
            Subir .html Mi ULima
          </button>

          {showScheduleActions && (
            <>
              <button
                type="button"
                onClick={onOpenWizard}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-[#111827] transition hover:bg-gray-50 active:scale-[0.98]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#F26522]" />
                Asistente
              </button>

              {/* Import / Export JSON dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setJsonMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-[#111827] transition hover:bg-gray-50 active:scale-[0.98]"
                >
                  <FileJson className="h-3.5 w-3.5 text-gray-500" />
                  JSON
                </button>

                {jsonMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setJsonMenuOpen(false)}
                    />
                    <div className="ulima-surface absolute right-0 z-50 mt-2 w-56 rounded-xl p-1.5 shadow-elevated">
                      <button
                        type="button"
                        onClick={() => {
                          onExportJson();
                          setJsonMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-gray-100"
                      >
                        <Download className="h-3.5 w-3.5 text-[#F26522]" />
                        Exportar configuración (.json)
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-gray-100"
                      >
                        <Upload className="h-3.5 w-3.5 text-emerald-600" />
                        Importar configuración (.json)
                      </button>
                    </div>
                  </>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>

              <button
                type="button"
                disabled={!canExportIcs}
                onClick={onExportIcs}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F26522] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#D95314] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Exportar a Google Calendar (.ics)
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
