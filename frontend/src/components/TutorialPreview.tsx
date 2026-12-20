import React, { useEffect, useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  FileCode2,
  Globe,
  MousePointerClick,
  UploadCloud,
} from 'lucide-react';

interface TutorialPreviewProps {
  activeStep: number;
  onStepChange: (step: number) => void;
}

export const TUTORIAL_STEPS = [
  {
    id: 0,
    short: 'Mi ULima',
    title: 'Entra a Mi ULima',
    desc: 'Inicia sesión normalmente en el portal de alumnos de la Universidad de Lima.',
  },
  {
    id: 1,
    short: 'Generador',
    title: 'Abre el Generador de Horarios',
    desc: 'Ingresa a Información para Matrícula → Generador de Horarios.',
  },
  {
    id: 2,
    short: 'Ctrl + S',
    title: 'Presiona Ctrl + S y guarda',
    desc: 'Guarda la página como “Página web, completa” (.html) en tu computadora.',
  },
  {
    id: 3,
    short: 'Subir .html',
    title: 'Arrastra el .html aquí',
    desc: 'Sube el archivo en OptiHora para cruzar tus secciones con MisProfesores.',
  },
] as const;

export const TutorialPreview: React.FC<TutorialPreviewProps> = ({
  activeStep,
  onStepChange,
}) => {
  const [hasCustomVideo, setHasCustomVideo] = useState(false);

  // Detectar si existe public/tutorial.mp4 (evitando el fallback text/html de Vite/SPA)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/tutorial.mp4', { method: 'HEAD', cache: 'no-store' });
        if (!mounted) return;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && !ct.includes('text/html') && (ct.includes('video') || ct === '')) {
          setHasCustomVideo(true);
        }
      } catch {
        // Sin video personalizado, usar animación interactiva
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Avance automático en bucle cada 3.6s cuando se usa la animación interactiva
  useEffect(() => {
    if (hasCustomVideo) return;
    const timer = window.setInterval(() => {
      onStepChange((activeStep + 1) % TUTORIAL_STEPS.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [hasCustomVideo, activeStep, onStepChange]);

  if (hasCustomVideo) {
    return (
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-900">
        <video
          src="/tutorial.mp4"
          autoPlay
          loop
          muted
          playsInline
          controls
          className="aspect-[16/10] w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-[#F9FAFB]">
      {/* Mini Browser Chrome */}
      <div className="flex items-center justify-between border-b border-gray-200 bg-white px-3.5 py-2">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />
        </div>
        <div className="flex items-center gap-1.5 rounded-md bg-gray-100 px-2.5 py-0.5 font-mono text-[10px] text-gray-500">
          <Globe className="h-3 w-3 text-[#F26522]" />
          {activeStep === 3 ? 'optihora.vercel.app' : 'miulima.ulima.edu.pe'}
        </div>
        <span className="font-mono text-[10px] font-semibold text-[#F26522]">
          {activeStep + 1}/4
        </span>
      </div>

      {/* Animated Stage */}
      <div className="relative flex h-[215px] flex-col items-center justify-center overflow-hidden p-5">
        {activeStep === 0 && (
          <div className="w-full max-w-[300px] animate-fadeIn rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F26522] text-[10px] font-extrabold text-white">
                  UL
                </span>
                <span className="text-xs font-bold text-gray-900">Portal Mi ULima</span>
              </div>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Sesión activa
              </span>
            </div>
            <div className="space-y-2">
              <div className="h-2.5 w-2/3 rounded bg-gray-200" />
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-2 text-[10px] font-medium text-gray-600">
                  Mis Cursos
                </div>
                <div className="rounded-lg border border-[#FFD6BF] bg-[#FFF4ED] p-2 text-[10px] font-bold text-[#D95314]">
                  Matrícula →
                </div>
              </div>
            </div>
          </div>
        )}

        {activeStep === 1 && (
          <div className="w-full max-w-[320px] rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-1.5 text-[10px] font-medium text-gray-500">
              <span>Mi ULima</span>
              <ChevronRight className="h-3 w-3" />
              <span className="text-gray-700">Información para Matrícula</span>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-[11px] text-gray-400">
                <span>Turno de Matrícula</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </div>
              <div className="relative flex items-center justify-between rounded-lg border-2 border-[#F26522] bg-[#FFF4ED] px-3 py-2.5 text-xs font-bold text-[#111827] shadow-sm">
                <div className="flex items-center gap-2">
                  <CalendarRange className="h-4 w-4 text-[#F26522]" />
                  <span>Generador de Horarios</span>
                </div>
                <MousePointerClick className="h-4 w-4 animate-bounce text-[#F26522]" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-[11px] text-gray-400">
                <span>Cursos Hábiles</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>
        )}

        {activeStep === 2 && (
          <div className="flex flex-col items-center gap-3.5">
            <div className="flex items-center gap-2">
              <kbd className="rounded-lg border-b-4 border-gray-300 bg-white px-3.5 py-2 font-mono text-sm font-bold text-gray-800 shadow-sm">
                Ctrl
              </kbd>
              <span className="text-sm font-bold text-gray-400">+</span>
              <kbd className="rounded-lg border-b-4 border-[#D95314] bg-[#F26522] px-4 py-2 font-mono text-sm font-bold text-white shadow-sm">
                S
              </kbd>
            </div>
            <div className="w-[270px] rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                Guardar como
              </p>
              <div className="mt-1.5 flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 font-mono text-[11px] text-gray-800">
                <span className="truncate">Generador_Horarios.html</span>
                <span className="rounded bg-[#FFF4ED] px-1.5 py-0.5 text-[9px] font-bold text-[#F26522]">
                  .html
                </span>
              </div>
              <p className="mt-1.5 text-[10px] text-gray-500">
                Tipo: <strong className="text-gray-700">Página web, completa</strong>
              </p>
            </div>
          </div>
        )}

        {activeStep === 3 && (
          <div className="relative flex w-full max-w-[320px] items-center justify-between gap-4">
            <div className="animate-float-drag z-10 flex flex-col items-center rounded-xl border border-[#FFD6BF] bg-white px-3 py-2.5 shadow-md">
              <FileCode2 className="h-6 w-6 text-[#F26522]" />
              <span className="mt-1 font-mono text-[10px] font-semibold text-gray-700">
                horario.html
              </span>
            </div>

            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#F26522] bg-[#FFF4ED] px-4 py-5 text-center">
              <UploadCloud className="h-6 w-6 text-[#F26522]" />
              <span className="mt-1 text-[11px] font-bold text-[#111827]">
                OptiHora
              </span>
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold text-emerald-800">
                <CheckCircle2 className="h-2.5 w-2.5" />
                Listo en ms
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Step Selector Bar */}
      <div className="grid grid-cols-4 border-t border-gray-200 bg-white">
        {TUTORIAL_STEPS.map((s) => {
          const isActive = s.id === activeStep;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onStepChange(s.id)}
              className={`border-b-2 px-2 py-2 text-[11px] font-semibold transition ${
                isActive
                  ? 'border-[#F26522] bg-[#FFF4ED]/60 text-[#D95314]'
                  : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-800'
              }`}
            >
              {s.id + 1}. {s.short}
            </button>
          );
        })}
      </div>
    </div>
  );
};
