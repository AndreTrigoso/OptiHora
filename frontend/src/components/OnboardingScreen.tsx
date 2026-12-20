import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Cpu,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import {
  parseMiUlimaHtmlFile,
  type MiUlimaParseResult,
} from '../services/miUlimaParser';
import { useUlimaProfs } from '../services/ulimaProfs';
import { TUTORIAL_STEPS, TutorialPreview } from './TutorialPreview';

interface OnboardingScreenProps {
  onHtmlParsed: (result: MiUlimaParseResult) => void;
  onStartDemo: () => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  onHtmlParsed,
  onStartDemo,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tutorialStep, setTutorialStep] = useState(0);

  const { count: profCount } = useUlimaProfs();

  const handleFile = async (file: File) => {
    setError(null);
    if (!/\.html?$/i.test(file.name)) {
      setError('Selecciona un archivo .html o .htm guardado desde el Generador de Horarios de Mi ULima.');
      return;
    }

    setIsParsing(true);
    try {
      const result = await parseMiUlimaHtmlFile(file);
      onHtmlParsed(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No pudimos leer el archivo HTML de Mi ULima.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#111827]">
      {/* Minimal Institutional Header */}
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F26522] text-white shadow-sm">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold tracking-tight text-[#111827]">
                  Opti<span className="text-[#F26522]">Hora</span>
                </span>
                <span className="rounded-md border border-[#FFD6BF] bg-[#FFF4ED] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#D95314]">
                  ULima
                </span>
              </div>
              <p className="text-[11px] text-[#4B5563]">
                Optimizador Matemático de Horarios
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            100% gratis · Privado
          </span>
        </div>
      </header>

      {/* Centered 2-Column Hero */}
      <main className="mx-auto flex max-w-6xl flex-col justify-center px-4 py-10 sm:px-6 lg:py-14">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Title + Big Drag & Drop + Demo Button */}
          <div className="flex flex-col gap-6 lg:col-span-6">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#FFD6BF] bg-[#FFF4ED] px-3 py-1 text-xs font-semibold text-[#D95314]">
                <Sparkles className="h-3.5 w-3.5" />
                {profCount > 0
                  ? `${profCount.toLocaleString('es-ES')} profesores de MisProfesores integrados`
                  : 'Catálogo MisProfesores ULima integrado'}
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
                Arma tu horario ideal de la{' '}
                <span className="text-[#F26522]">ULima</span>
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#4B5563] sm:text-base">
                Sube el archivo <code className="rounded bg-gray-200/70 px-1.5 py-0.5 font-mono text-xs text-gray-800">.html</code> de tu Generador de Horarios de Mi ULima, elige tus cursos y preferencias, y OptiHora encontrará tus 3 mejores combinaciones sin cruces al instante.
              </p>
            </div>

            {/* Drag & Drop Card */}
            <div className="ulima-surface rounded-2xl p-5 sm:p-6">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`group flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                  isDragging
                    ? 'border-[#F26522] bg-[#FFF4ED]'
                    : 'border-gray-300 bg-[#F9FAFB] hover:border-[#F26522] hover:bg-[#FFF4ED]/50'
                }`}
              >
                <div
                  className={`mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl transition ${
                    isDragging
                      ? 'bg-[#F26522] text-white shadow-ulima-glow'
                      : 'bg-[#FFF4ED] text-[#F26522] group-hover:bg-[#F26522] group-hover:text-white'
                  }`}
                >
                  <UploadCloud className="h-7 w-7" />
                </div>

                <p className="text-base font-bold text-[#111827]">
                  {isParsing
                    ? 'Analizando tu archivo de Mi ULima...'
                    : 'Arrastra tu archivo .html de Mi ULima aquí'}
                </p>
                <p className="mt-1 text-xs text-[#4B5563]">
                  o haz clic para seleccionarlo desde tu computadora
                </p>

                <span className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#F26522] px-4 py-2 text-xs font-bold text-white shadow-sm transition group-hover:bg-[#D95314]">
                  Seleccionar archivo .html
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".html,.htm,text/html"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFile(file);
                    e.target.value = '';
                  }}
                />
              </div>

              {error && (
                <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  <span>{error}</span>
                </div>
              )}

              <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-gray-100 pt-4 sm:flex-row">
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs font-bold text-[#111827] transition hover:border-[#F26522] hover:bg-[#FFF4ED] hover:text-[#D95314] sm:w-auto"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#F26522]" />
                  Probar con Ciclo Demo
                </button>

                <div className="flex items-center gap-1.5 text-[11px] text-[#4B5563]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>100% en tu navegador · Nunca pedimos tu contraseña</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Animated Tutorial + 4 Steps */}
          <div className="ulima-surface rounded-2xl p-5 sm:p-6 lg:col-span-6">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#111827]">
                ¿Cómo obtener tu archivo .html en 20 segundos?
              </h2>
              <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-semibold text-gray-600">
                4 pasos simples
              </span>
            </div>

            <TutorialPreview
              activeStep={tutorialStep}
              onStepChange={setTutorialStep}
            />

            <ol className="mt-4 space-y-2">
              {TUTORIAL_STEPS.map((item) => {
                const isActive = item.id === tutorialStep;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setTutorialStep(item.id)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-2.5 text-left transition ${
                        isActive
                          ? 'border-[#FFD6BF] bg-[#FFF4ED]'
                          : 'border-transparent hover:bg-gray-50'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold transition ${
                          isActive
                            ? 'bg-[#F26522] text-white'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {item.id + 1}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold ${
                            isActive ? 'text-[#D95314]' : 'text-[#111827]'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-snug text-[#4B5563]">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </main>
    </div>
  );
};
