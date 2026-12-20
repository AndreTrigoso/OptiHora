import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  Clock,
  Cpu,
  Moon,
  Search,
  Sparkles,
  Star,
  Sunrise,
  Zap,
} from 'lucide-react';
import { getCoursePalette } from '../data/scheduleDefaults';
import type { MiUlimaParseResult } from '../services/miUlimaParser';
import type { Course, Weights } from '../types/schedule';
import { MainNavTabs, type MainTab } from './MainNavTabs';

interface PreferencesWizardProps {
  activeTab: MainTab;
  onTabChange: (tab: MainTab) => void;
  courses: Course[];
  initialWeights: Weights;
  importSummary: MiUlimaParseResult | null;
  onBackToOnboarding: () => void;
  onComplete: (selectedCourses: Course[], weights: Weights) => void;
}

type PreferenceLevel = 0 | 5 | 10;

interface QuestionDef {
  key: keyof Weights;
  question: string;
  helper: string;
  icon: React.ReactNode;
}

const QUESTIONS: QuestionDef[] = [
  {
    key: 'weight_professor',
    question: '¿Qué tan importante es llevar con los mejores profes (MisProfesores)?',
    helper: 'Prioriza las secciones con mayor calificación promedio en MisProfesores.',
    icon: <Star className="h-4 w-4 text-amber-500" />,
  },
  {
    key: 'weight_min_gaps',
    question: '¿Quieres evitar huecos / horas muertas entre clases?',
    helper: 'Agrupa tus bloques de forma continua para pasar menos tiempo esperando.',
    icon: <Clock className="h-4 w-4 text-[#F26522]" />,
  },
  {
    key: 'weight_free_days',
    question: '¿Prefieres tener días libres en la semana?',
    helper: 'Concentra tus clases para dejar uno o más días completamente libres.',
    icon: <CalendarCheck className="h-4 w-4 text-emerald-600" />,
  },
  {
    key: 'weight_no_early',
    question: '¿Quieres evitar clases temprano en la mañana (antes de las 9:00 AM)?',
    helper: 'Reduce las clases programadas entre las 07:00 y las 09:00 AM.',
    icon: <Sunrise className="h-4 w-4 text-sky-500" />,
  },
  {
    key: 'weight_no_late',
    question: '¿Quieres evitar clases de noche (después de las 7:00 PM)?',
    helper: 'Reduce las clases programadas entre las 07:00 PM y las 10:00 PM.',
    icon: <Moon className="h-4 w-4 text-indigo-500" />,
  },
];

const LEVEL_OPTIONS: Array<{ value: PreferenceLevel; label: string }> = [
  { value: 0, label: 'Nada' },
  { value: 5, label: 'Algo' },
  { value: 10, label: 'Mucho' },
];

function quantizeWeight(w: number): PreferenceLevel {
  if (w <= 2) return 0;
  if (w >= 8) return 10;
  return 5;
}

export const PreferencesWizard: React.FC<PreferencesWizardProps> = ({
  activeTab,
  onTabChange,
  courses,
  initialWeights,
  importSummary,
  onBackToOnboarding,
  onComplete,
}) => {
  const [step, setStep] = useState<'courses' | 'preferences'>('courses');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(courses.filter((c) => c.active).map((c) => c.id))
  );

  const [answers, setAnswers] = useState<Record<keyof Weights, PreferenceLevel>>({
    weight_professor: quantizeWeight(initialWeights.weight_professor),
    weight_min_gaps: quantizeWeight(initialWeights.weight_min_gaps),
    weight_free_days: quantizeWeight(initialWeights.weight_free_days),
    weight_no_early: quantizeWeight(initialWeights.weight_no_early),
    weight_no_late: quantizeWeight(initialWeights.weight_no_late),
  });

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    );
  }, [courses, searchQuery]);

  const selectedCoursesList = useMemo(
    () => courses.filter((c) => selectedIds.has(c.id)),
    [courses, selectedIds]
  );

  const totalCredits = useMemo(
    () => selectedCoursesList.reduce((acc, c) => acc + (c.credits ?? 0), 0),
    [selectedCoursesList]
  );

  const toggleCourse = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleFinish = () => {
    const nextCourses = courses.map((c) => ({
      ...c,
      active: selectedIds.has(c.id),
    }));
    const computedWeights: Weights = {
      weight_professor: answers.weight_professor,
      weight_min_gaps: answers.weight_min_gaps,
      weight_free_days: answers.weight_free_days,
      weight_no_early: answers.weight_no_early,
      weight_no_late: answers.weight_no_late,
    };
    onComplete(nextCourses, computedWeights);
  };

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#111827]">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F26522] text-white">
              <Cpu className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-[#111827]">
              Opti<span className="text-[#F26522]">Hora</span>
            </span>
          </div>

          <MainNavTabs activeTab={activeTab} onChange={onTabChange} />

          {/* Stepper Pill */}
          <div className="flex items-center gap-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStep('courses')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition ${
                step === 'courses'
                  ? 'bg-[#FFF4ED] text-[#D95314] ring-1 ring-[#FFD6BF]'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-current text-[10px]">
                <span className="text-white">{step === 'preferences' ? '✓' : '1'}</span>
              </span>
              Cursos
            </button>
            <span className="h-px w-4 bg-gray-300" />
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => setStep('preferences')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition ${
                step === 'preferences'
                  ? 'bg-[#FFF4ED] text-[#D95314] ring-1 ring-[#FFD6BF]'
                  : 'bg-gray-100 text-gray-500 disabled:opacity-50'
              }`}
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${
                  step === 'preferences'
                    ? 'bg-[#F26522] text-white'
                    : 'bg-gray-300 text-gray-700'
                }`}
              >
                2
              </span>
              Preferencias
            </button>
          </div>
        </div>
      </header>

      {/* Main Wizard Card */}
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="ulima-surface overflow-hidden rounded-2xl shadow-elevated">
          {/* Step 2A: Courses Selection */}
          {step === 'courses' && (
            <div className="flex flex-col">
              <div className="border-b border-gray-200 px-6 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#F26522]">
                      Paso 1 de 2
                    </span>
                    <h1 className="mt-0.5 text-xl font-extrabold text-[#111827]">
                      ¿Qué cursos llevarás este ciclo?
                    </h1>
                    <p className="mt-1 text-xs text-[#4B5563]">
                      Marca los 4 a 6 cursos que planeas matricular este ciclo para calcular tu horario.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-[#FFD6BF] bg-[#FFF4ED] px-3.5 py-2">
                    <BookOpen className="h-4 w-4 text-[#F26522]" />
                    <div className="text-right">
                      <p className="font-mono text-sm font-extrabold text-[#D95314]">
                        {selectedIds.size} {selectedIds.size === 1 ? 'curso' : 'cursos'}
                      </p>
                      {totalCredits > 0 && (
                        <p className="text-[10px] font-medium text-[#9A3412]">
                          {totalCredits} créditos
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Mi ULima import metadata badge */}
                {importSummary && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
                    <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>
                        {importSummary.meta.cycleLabel
                          ? `Ciclo ${importSummary.meta.cycleLabel}`
                          : 'Mi ULima importado'}
                      </strong>
                      {importSummary.meta.specialty ? ` · ${importSummary.meta.specialty}` : ''}
                      {' · '}
                      {importSummary.stats.coursesWithSections} cursos con secciones ·{' '}
                      <strong>{importSummary.stats.uniqueMatchedProfessors}</strong> profesores vinculados con MisProfesores
                    </span>
                  </div>
                )}

                {/* Search + Quick Clear */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar curso por nombre o código..."
                      className="w-full rounded-xl border border-gray-300 bg-white py-2 pl-9 pr-3 text-xs text-[#111827] placeholder-gray-400 outline-none focus:border-[#F26522] focus:ring-2 focus:ring-[#FFF4ED]"
                    />
                  </div>
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
                    >
                      Limpiar selección
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Course Checkboxes */}
              <div className="max-h-[420px] divide-y divide-gray-100 overflow-y-auto px-4 py-2 sm:px-6">
                {filteredCourses.length === 0 ? (
                  <div className="py-10 text-center text-xs text-gray-500">
                    No hay cursos que coincidan con “{searchQuery}”.
                  </div>
                ) : (
                  filteredCourses.map((course) => {
                    const checked = selectedIds.has(course.id);
                    const palette = getCoursePalette(course.color);

                    return (
                      <label
                        key={course.id}
                        onClick={() => toggleCourse(course.id)}
                        className={`my-1.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition ${
                          checked
                            ? 'border-[#FFD6BF] bg-[#FFF4ED]/70 shadow-sm'
                            : 'border-transparent hover:border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                              checked
                                ? 'border-[#F26522] bg-[#F26522] text-white'
                                : 'border-gray-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                          </span>

                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${palette.dot}`} />

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#4B5563]">
                                {course.code}
                              </span>
                              <span className="truncate text-sm font-bold text-[#111827]">
                                {course.name}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#4B5563]">
                              <span>
                                {course.sections.length}{' '}
                                {course.sections.length === 1 ? 'sección' : 'secciones'}
                              </span>
                              {course.credits !== undefined && (
                                <>
                                  <span className="text-gray-300">·</span>
                                  <span>{course.credits} cr.</span>
                                </>
                              )}
                              {course.level !== undefined && (
                                <>
                                  <span className="text-gray-300">·</span>
                                  <span>Nivel {course.level}</span>
                                </>
                              )}
                              {course.category && (
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    course.category === 'O'
                                      ? 'bg-gray-100 text-gray-700'
                                      : 'bg-sky-50 text-sky-700'
                                  }`}
                                >
                                  {course.category === 'O'
                                    ? 'Obligatorio'
                                    : course.category === 'E'
                                      ? 'Electivo'
                                      : course.category}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              {/* Footer Step 2A */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-[#F9FAFB] px-6 py-4">
                <button
                  type="button"
                  onClick={onBackToOnboarding}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Subir otro archivo
                </button>

                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => setStep('preferences')}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#F26522] px-5 py-2.5 text-xs font-bold text-white shadow-ulima-glow transition hover:bg-[#D95314] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Continuar a preferencias
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 2B: Friendly Preferences Questionnaire */}
          {step === 'preferences' && (
            <div className="flex flex-col">
              <div className="border-b border-gray-200 px-6 py-5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#F26522]">
                  Paso 2 de 2
                </span>
                <h1 className="mt-0.5 text-xl font-extrabold text-[#111827]">
                  Cuéntanos cómo prefieres tu horario
                </h1>
                <p className="mt-1 text-xs text-[#4B5563]">
                  Responde estas 5 preguntas rápidas. Luego podrás hacer ajustes finos en cualquier momento.
                </p>
              </div>

              <div className="space-y-3.5 px-6 py-5">
                {QUESTIONS.map((q) => {
                  const selected = answers[q.key];
                  return (
                    <div
                      key={q.key}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 transition hover:border-gray-300 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-50 ring-1 ring-gray-200">
                          {q.icon}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[#111827]">{q.question}</p>
                          <p className="mt-0.5 text-[11px] text-[#4B5563]">{q.helper}</p>
                        </div>
                      </div>

                      <div className="grid shrink-0 grid-cols-3 gap-1.5 rounded-xl bg-gray-100 p-1 sm:w-[220px]">
                        {LEVEL_OPTIONS.map((opt) => {
                          const isSelected = selected === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setAnswers((prev) => ({ ...prev, [q.key]: opt.value }))
                              }
                              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                                isSelected
                                  ? 'bg-[#F26522] text-white shadow-sm'
                                  : 'text-gray-600 hover:bg-white/70 hover:text-gray-900'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer Step 2B */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-[#F9FAFB] px-6 py-4">
                <button
                  type="button"
                  onClick={() => setStep('courses')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Volver a cursos ({selectedIds.size})
                </button>

                <button
                  type="button"
                  onClick={handleFinish}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#F26522] px-6 py-2.5 text-sm font-bold text-white shadow-ulima-glow transition hover:bg-[#D95314] active:scale-[0.99]"
                >
                  <Zap className="h-4 w-4 fill-white" />
                  Generar mi horario óptimo
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
