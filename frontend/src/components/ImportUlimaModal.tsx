import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  parseMiUlimaHtmlFile,
  type MiUlimaParseResult,
} from '../services/miUlimaParser';
import type { Course } from '../types/schedule';

interface ImportUlimaModalProps {
  onClose: () => void;
  onConfirmImport: (courses: Course[], result: MiUlimaParseResult) => void;
}

const GUIDE_STEPS = [
  {
    step: 1,
    title: 'Entra a Mi ULima',
    desc: 'Inicia sesión normalmente en el portal de alumnos desde tu navegador.',
  },
  {
    step: 2,
    title: 'Abre el Generador de Horarios',
    desc: 'Ve a Información para Matrícula → Generador de Horarios.',
  },
  {
    step: 3,
    title: 'Guarda la página con Ctrl + S',
    desc: 'Presiona Ctrl + S (o Cmd + S en Mac) y guarda como “Página web, completa” (.html).',
  },
  {
    step: 4,
    title: 'Sube el archivo .html aquí',
    desc: 'Arrástralo a la zona de la izquierda. Cruzaremos tus profes con MisProfesores al instante.',
  },
];

export const ImportUlimaModal: React.FC<ImportUlimaModalProps> = ({
  onClose,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<MiUlimaParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setParseResult(null);
    setFileName(file.name);

    if (!/\.html?$/i.test(file.name)) {
      setError('Por favor selecciona un archivo .html o .htm guardado desde Mi ULima.');
      return;
    }

    setIsParsing(true);
    try {
      const result = await parseMiUlimaHtmlFile(file);
      setParseResult(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el archivo HTML de Mi ULima.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#FFD6BF] bg-[#FFF4ED]">
              <GraduationCap className="h-5 w-5 text-[#F26522]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#111827]">
                Importar Generador de Horarios — Mi ULima
              </h2>
              <p className="text-xs text-[#4B5563]">
                Extrae cursos, secciones, aulas y vincula automáticamente los puntajes de MisProfesores.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2-Column Body */}
        <div className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-2">
          {/* Left Column: Drag & Drop + Immediate Feedback */}
          <div className="flex flex-col gap-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`group flex min-h-[210px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? 'border-[#F26522] bg-[#FFF4ED]'
                  : parseResult
                    ? 'border-emerald-400 bg-emerald-50/70 hover:border-emerald-500'
                    : 'border-gray-300 bg-[#F9FAFB] hover:border-[#F26522] hover:bg-[#FFF4ED]/50'
              }`}
            >
              <div
                className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl transition ${
                  isDragging
                    ? 'bg-[#F26522] text-white'
                    : parseResult
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-[#FFF4ED] text-[#F26522] group-hover:bg-[#F26522] group-hover:text-white'
                }`}
              >
                {parseResult ? (
                  <FileCode2 className="h-6 w-6" />
                ) : (
                  <UploadCloud className="h-6 w-6" />
                )}
              </div>

              <p className="text-sm font-bold text-[#111827]">
                {isParsing
                  ? 'Analizando archivo de Mi ULima...'
                  : fileName
                    ? fileName
                    : 'Arrastra tu archivo .html aquí'}
              </p>
              <p className="mt-1 text-xs text-[#4B5563]">
                {fileName
                  ? 'Haz clic para elegir otro archivo .html'
                  : 'o haz clic para seleccionarlo desde tu computadora'}
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,text/html"
                className="hidden"
                onChange={handleInputChange}
              />
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <span>{error}</span>
              </div>
            )}

            {parseResult && (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-emerald-900">
                      {parseResult.meta.cycleLabel
                        ? `Ciclo ${parseResult.meta.cycleLabel} detectado`
                        : 'Archivo de Mi ULima detectado'}
                      {' · '}
                      {parseResult.stats.coursesWithSections} cursos con secciones
                      {' · '}
                      {parseResult.stats.uniqueMatchedProfessors} profesores vinculados con MisProfesores
                    </p>
                    {parseResult.meta.specialty && (
                      <p className="mt-0.5 text-[11px] text-emerald-800">
                        Carrera: {parseResult.meta.specialty}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center font-mono">
                  <div className="rounded-xl border border-gray-200 bg-white px-2 py-2">
                    <p className="text-base font-extrabold text-[#111827]">
                      {parseResult.stats.coursesWithSections}
                    </p>
                    <p className="text-[10px] text-[#4B5563]">Cursos</p>
                  </div>
                  <div className="rounded-xl border border-gray-200 bg-white px-2 py-2">
                    <p className="text-base font-extrabold text-[#F26522]">
                      {parseResult.stats.totalSections}
                    </p>
                    <p className="text-[10px] text-[#4B5563]">Secciones</p>
                  </div>
                  <div className="rounded-xl border border-gray-200 bg-white px-2 py-2">
                    <p className="text-base font-extrabold text-amber-600">
                      {parseResult.stats.uniqueMatchedProfessors}
                    </p>
                    <p className="text-[10px] text-[#4B5563]">Profes MP</p>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-[#FFD6BF] bg-[#FFF4ED] px-3 py-2 text-[11px] text-[#9A3412]">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F26522]" />
                  <span>
                    En el siguiente paso podrás marcar los 4–6 cursos que llevarás este ciclo.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: 4-Step Guide + Privacy Note */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-gray-200 bg-[#F9FAFB] p-5">
            <div>
              <h3 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-[#4B5563]">
                Guía rápida en 4 pasos
              </h3>
              <ol className="space-y-3.5">
                {GUIDE_STEPS.map((item) => (
                  <li key={item.step} className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F26522] font-mono text-xs font-bold text-white">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-xs font-bold text-[#111827]">{item.title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#4B5563]">
                        {item.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[11px] text-emerald-800">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p className="leading-relaxed">
                <strong>100% en tu navegador:</strong> el análisis ocurre localmente en tu
                dispositivo. Nunca subimos tu archivo a ningún servidor ni pedimos tu contraseña de
                Mi ULima.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-gray-200 bg-[#F9FAFB] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!parseResult}
            onClick={() => {
              if (parseResult) {
                onConfirmImport(parseResult.courses, parseResult);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F26522] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#D95314] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <GraduationCap className="h-4 w-4" />
            {parseResult
              ? `Continuar con ${parseResult.stats.coursesWithSections} cursos`
              : 'Continuar'}
          </button>
        </div>
      </div>
    </div>
  );
};
