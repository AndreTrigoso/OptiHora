import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  Plus,
  Sliders,
  Trash2,
  Zap,
} from 'lucide-react';
import { getCoursePalette } from '../data/scheduleDefaults';
import { useUlimaProfs } from '../services/ulimaProfs';
import type { Course, Section, Weights } from '../types/schedule';
import { formatBlockLabel } from '../utils/bitmask';

interface ConfigPanelProps {
  courses: Course[];
  weights: Weights;
  isOptimizing: boolean;
  onToggleCourse: (courseId: string) => void;
  onAddCourse: () => void;
  onEditCourse: (course: Course) => void;
  onDeleteCourse: (courseId: string) => void;
  onWeightChange: (key: keyof Weights, value: number) => void;
  onOptimize: () => void;
  onInspectSection: (course: Course, section: Section) => void;
}

const SLIDER_CONFIG: Array<{
  key: keyof Weights;
  label: string;
  hint: string;
}> = [
  {
    key: 'weight_min_gaps',
    label: 'Menos huecos',
    hint: 'Compacta las clases para evitar horas muertas',
  },
  {
    key: 'weight_free_days',
    label: 'Más días libres',
    hint: 'Prioriza dejar días completos sin clases',
  },
  {
    key: 'weight_no_early',
    label: 'Evitar mañanas',
    hint: 'Penaliza clases antes de las 09:00 AM',
  },
  {
    key: 'weight_no_late',
    label: 'Evitar noches',
    hint: 'Penaliza clases después de las 07:00 PM',
  },
  {
    key: 'weight_professor',
    label: 'Mejores profes',
    hint: 'Maximiza el rating promedio docente (★ 1–5)',
  },
];

export const ConfigPanel: React.FC<ConfigPanelProps> = ({
  courses,
  weights,
  isOptimizing,
  onToggleCourse,
  onAddCourse,
  onEditCourse,
  onDeleteCourse,
  onWeightChange,
  onOptimize,
  onInspectSection,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { findMatch: findProfMatch } = useUlimaProfs();

  const activeCourses = courses.filter((c) => c.active);

  return (
    <aside className="flex flex-col gap-4">
      {/* Courses Card */}
      <section className="ulima-surface rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#F26522]" />
            <h2 className="text-sm font-bold text-[#111827]">
              Cursos del Ciclo
            </h2>
            <span className="rounded-full bg-[#FFF4ED] px-2 py-0.5 font-mono text-[11px] font-bold text-[#D95314]">
              {activeCourses.length}/{courses.length}
            </span>
          </div>

          <button
            type="button"
            onClick={onAddCourse}
            className="inline-flex items-center gap-1 rounded-lg border border-[#FFD6BF] bg-[#FFF4ED] px-2.5 py-1.5 text-xs font-bold text-[#D95314] transition hover:bg-[#FFE8D9] active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            Agregar
          </button>
        </div>

        {courses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 px-4 py-6 text-center text-xs text-[#4B5563]">
            No hay cursos cargados. Sube tu archivo <strong>.html de Mi ULima</strong> o agrega un curso manualmente.
          </div>
        ) : (
          <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
            {courses.map((course) => {
              const palette = getCoursePalette(course.color);
              const isExpanded = expandedId === course.id;

              return (
                <div
                  key={course.id}
                  className={`rounded-xl border transition ${
                    course.active
                      ? 'border-gray-200 bg-white shadow-sm'
                      : 'border-gray-100 bg-[#F9FAFB] opacity-65'
                  }`}
                >
                  <div className="flex items-center gap-2.5 px-3 py-2.5">
                    {/* Active Toggle */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={course.active}
                      onClick={() => onToggleCourse(course.id)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                        course.active ? 'bg-[#F26522]' : 'bg-gray-300'
                      }`}
                      title={course.active ? 'Desactivar curso' : 'Activar curso'}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          course.active ? 'translate-x-[18px]' : 'translate-x-1'
                        }`}
                      />
                    </button>

                    {/* Color dot & Info */}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : course.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${palette.dot}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold text-[#4B5563]">
                            {course.code}
                          </span>
                          <span className="truncate text-xs font-bold text-[#111827]">
                            {course.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#4B5563]">
                          {course.sections.length}{' '}
                          {course.sections.length === 1 ? 'sección' : 'secciones'}
                          {course.credits !== undefined && ` · ${course.credits} cr.`}
                          {course.category &&
                            ` · ${
                              course.category === 'O'
                                ? 'Oblig.'
                                : course.category === 'E'
                                  ? 'Elect.'
                                  : course.category
                            }`}
                        </p>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      )}
                    </button>

                    {/* Edit & Delete */}
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onEditCourse(course)}
                        className="rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-[#F26522]"
                        title="Editar curso y secciones"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCourse(course.id)}
                        className="rounded-md p-1.5 text-gray-400 transition hover:bg-rose-50 hover:text-rose-600"
                        title="Eliminar curso"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Sections preview drawer */}
                  {isExpanded && (
                    <div className="space-y-1.5 border-t border-gray-100 bg-[#F9FAFB] px-3 py-2.5">
                      {course.sections.map((sec) => {
                        const profMatch = findProfMatch(sec.professor);
                        return (
                          <div
                            key={sec.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => onInspectSection(course, sec)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onInspectSection(course, sec);
                              }
                            }}
                            title="Ver reseñas y detalles del profesor"
                            className="cursor-pointer rounded-lg border border-gray-200/80 bg-white px-2.5 py-1.5 text-[11px] transition hover:border-[#FFD6BF] hover:bg-[#FFF4ED]/40"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-semibold text-[#111827]">
                                {sec.code} · {sec.professor}
                              </span>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {profMatch && (
                                  <a
                                    href={profMatch.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    title={`Ver perfil en MisProfesores (${profMatch.reviews} evals)`}
                                    className="inline-flex items-center gap-0.5 rounded border border-[#FFD6BF] bg-[#FFF4ED] px-1.5 py-0.5 text-[9px] font-bold text-[#D95314] transition hover:bg-[#FFE8D9]"
                                  >
                                    MP
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </a>
                                )}
                                <span className="font-mono font-semibold text-amber-600">
                                  ★ {sec.professor_rating.toFixed(1)}
                                </span>
                              </div>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#4B5563]">
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  sec.modality === 'Virtual'
                                    ? 'bg-sky-50 text-sky-700'
                                    : 'bg-gray-100 text-gray-700'
                                }`}
                              >
                                {sec.modality}
                              </span>
                              {sec.classroom && (
                                <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[9px] font-medium text-gray-700">
                                  Aula {sec.classroom}
                                </span>
                              )}
                              {sec.blocks.map((blk, idx) => (
                                <span key={idx} className="font-mono text-gray-500">
                                  {formatBlockLabel(blk)}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Preference Sliders Card (Ajuste Fino) */}
      <section className="ulima-surface rounded-2xl p-4">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#F26522]" />
            <h2 className="text-sm font-bold text-[#111827]">Ajuste Fino (0–10)</h2>
          </div>
        </div>

        <div className="space-y-3.5">
          {SLIDER_CONFIG.map(({ key, label, hint }) => (
            <div key={key}>
              <div className="mb-1 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-[#111827]">{label}</span>
                  <p className="text-[10px] text-[#4B5563]">{hint}</p>
                </div>
                <span className="rounded-md border border-[#FFD6BF] bg-[#FFF4ED] px-2 py-0.5 font-mono text-xs font-bold text-[#D95314]">
                  {weights[key]}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={weights[key]}
                onChange={(e) => onWeightChange(key, Number(e.target.value))}
                className="opti-slider w-full"
              />
            </div>
          ))}
        </div>

        {/* Optimize CTA Button */}
        <button
          type="button"
          disabled={isOptimizing || activeCourses.length === 0}
          onClick={onOptimize}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#F26522] px-4 py-3 text-sm font-bold text-white shadow-ulima-glow transition hover:bg-[#D95314] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Zap className="h-4 w-4 fill-white" />
          {isOptimizing ? 'Actualizando horarios...' : 'Actualizar horarios'}
        </button>
      </section>
    </aside>
  );
};
