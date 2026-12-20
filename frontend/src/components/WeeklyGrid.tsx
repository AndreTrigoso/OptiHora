import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Ban,
  BookOpen,
  CalendarCheck,
  Clock,
  Eraser,
  Laptop,
  MapPin,
  Star,
  Trophy,
} from 'lucide-react';
import { getCoursePalette } from '../data/scheduleDefaults';
import type {
  Course,
  ScheduleSolution,
  Section,
  SolverResult,
  TimeBlock,
  WeekMask,
} from '../types/schedule';
import {
  countBlockedSlots,
  DAY_NAMES,
  DAY_SHORT,
  isSlotSet,
  NUM_DAYS,
  NUM_SLOTS,
  slotToTime,
} from '../utils/bitmask';

interface WeeklyGridProps {
  courses: Course[];
  solverResult: SolverResult | null;
  selectedRankIndex: number;
  blockedMask: WeekMask;
  onSelectRankIndex: (idx: number) => void;
  onToggleBlockedSlot: (day: number, slot: number) => void;
  onClearBlocked: () => void;
  onInspectSection: (course: Course, section: Section) => void;
}

interface PlacedClassBlock {
  course: Course;
  section: Section;
  block: TimeBlock;
}

const ROW_HEIGHT = 28; // px por bloque de 30 minutos (30 * 28 = 840px altura total)

export const WeeklyGrid: React.FC<WeeklyGridProps> = ({
  courses,
  solverResult,
  selectedRankIndex,
  blockedMask,
  onSelectRankIndex,
  onToggleBlockedSlot,
  onClearBlocked,
  onInspectSection,
}) => {
  const solutions = solverResult?.solutions ?? [];
  const activeSolution: ScheduleSolution | null =
    solutions[selectedRankIndex] ?? solutions[0] ?? null;

  const blockedCount = useMemo(() => countBlockedSlots(blockedMask), [blockedMask]);
  const activeCourses = useMemo(() => courses.filter((c) => c.active), [courses]);
  const totalCredits = useMemo(
    () => activeCourses.reduce((acc, c) => acc + (c.credits ?? 0), 0),
    [activeCourses]
  );

  const placedByDay = useMemo(() => {
    const byDay: PlacedClassBlock[][] = Array.from({ length: NUM_DAYS }, () => []);
    if (!activeSolution) return byDay;

    const sectionMap = new Map<string, { course: Course; section: Section }>();
    for (const c of courses) {
      for (const s of c.sections) {
        sectionMap.set(s.id, { course: c, section: s });
      }
    }

    for (const secId of activeSolution.section_ids) {
      const hit = sectionMap.get(secId);
      if (!hit) continue;
      for (const blk of hit.section.blocks) {
        if (blk.day >= 0 && blk.day < NUM_DAYS) {
          byDay[blk.day].push({
            course: hit.course,
            section: hit.section,
            block: blk,
          });
        }
      }
    }
    return byDay;
  }, [courses, activeSolution]);

  const occupiedSlotsByDay = useMemo(() => {
    const masks = [0, 0, 0, 0, 0, 0];
    for (let d = 0; d < NUM_DAYS; d++) {
      for (const item of placedByDay[d]) {
        for (let s = item.block.startSlot; s < item.block.endSlot; s++) {
          masks[d] |= 1 << s;
        }
      }
    }
    return masks;
  }, [placedByDay]);

  const tabLabels = ['Opción #1 (Óptima)', 'Opción #2', 'Opción #3'];

  return (
    <section className="flex min-w-0 flex-1 flex-col gap-4">
      {/* Top 3 Tabs + KPIs */}
      <div className="ulima-surface rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Solution Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {[0, 1, 2].map((idx) => {
              const sol = solutions[idx];
              const isSelected = idx === selectedRankIndex && Boolean(sol);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!sol}
                  onClick={() => onSelectRankIndex(idx)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    isSelected
                      ? 'border-[#F26522] bg-[#F26522] text-white shadow-sm'
                      : sol
                        ? 'border-gray-200 bg-white text-[#111827] hover:border-[#FFD6BF] hover:bg-[#FFF4ED] hover:text-[#D95314]'
                        : 'cursor-not-allowed border-gray-100 bg-gray-50 text-gray-400'
                  }`}
                >
                  {idx === 0 && (
                    <Trophy
                      className={`h-3.5 w-3.5 ${
                        isSelected ? 'text-amber-200' : 'text-amber-500'
                      }`}
                    />
                  )}
                  <span>{tabLabels[idx]}</span>
                  {sol && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-gray-100 text-[#4B5563]'
                      }`}
                    >
                      {sol.score.toFixed(1)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Blocked slots indicator & clear button */}
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-[11px] text-[#4B5563] xl:inline-flex">
              <Ban className="h-3.5 w-3.5 text-rose-500" />
              Clic en celdas vacías para bloquear horarios
            </span>
            {blockedCount > 0 && (
              <button
                type="button"
                onClick={onClearBlocked}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
              >
                <Eraser className="h-3.5 w-3.5" />
                Limpiar bloqueos ({(blockedCount * 0.5).toFixed(1)}h)
              </button>
            )}
          </div>
        </div>

        {/* KPI Cards Row */}
        {activeSolution && solverResult && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-gray-200/90 bg-[#F9FAFB] px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5563]">
                <span>Días libres</span>
                <CalendarCheck className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <p className="mt-1 font-mono text-lg font-extrabold text-[#111827]">
                {activeSolution.free_days}
                <span className="text-xs font-normal text-[#4B5563]"> / 6 días</span>
              </p>
            </div>

            <div className="rounded-xl border border-gray-200/90 bg-[#F9FAFB] px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5563]">
                <span>Huecos / sem</span>
                <Clock className="h-3.5 w-3.5 text-[#F26522]" />
              </div>
              <p className="mt-1 font-mono text-lg font-extrabold text-[#111827]">
                {activeSolution.total_gap_hours.toFixed(1)}
                <span className="text-xs font-normal text-[#4B5563]"> hrs</span>
              </p>
            </div>

            <div className="rounded-xl border border-gray-200/90 bg-[#F9FAFB] px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5563]">
                <span>Rating promedio</span>
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
              </div>
              <p className="mt-1 font-mono text-lg font-extrabold text-amber-600">
                ★ {activeSolution.avg_professor_rating.toFixed(2)}
                <span className="text-xs font-normal text-[#4B5563]"> / 5.0</span>
              </p>
            </div>

            <div className="rounded-xl border border-gray-200/90 bg-[#F9FAFB] px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5563]">
                <span>{totalCredits > 0 ? 'Créditos' : 'Cursos activos'}</span>
                <BookOpen className="h-3.5 w-3.5 text-[#F26522]" />
              </div>
              <p className="mt-1 font-mono text-lg font-extrabold text-[#111827]">
                {totalCredits > 0 ? (
                  <>
                    {totalCredits}
                    <span className="text-xs font-normal text-[#4B5563]">
                      {' '}
                      cr. ({activeCourses.length})
                    </span>
                  </>
                ) : (
                  <>
                    {activeCourses.length}
                    <span className="text-xs font-normal text-[#4B5563]"> cursos</span>
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        {/* Infeasible Alert */}
        {solverResult?.status === 'infeasible' && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
              <div>
                <p className="font-bold">Horario infactible (0 combinaciones sin cruces)</p>
                <p className="text-rose-700/90">
                  Las secciones activas se cruzan entre sí o chocan con tus franjas bloqueadas.
                  Desbloquea horarios en la grilla o desactiva temporalmente un curso.
                </p>
              </div>
            </div>
            {blockedCount > 0 && (
              <button
                type="button"
                onClick={onClearBlocked}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
              >
                Quitar bloqueos
              </button>
            )}
          </div>
        )}

        {solverResult?.status === 'empty' && (
          <div className="mt-4 rounded-xl border border-[#FFD6BF] bg-[#FFF4ED] px-4 py-3 text-xs font-medium text-[#9A3412]">
            Activa al menos un curso en el panel izquierdo para calcular tus horarios óptimos.
          </div>
        )}
      </div>

      {/* Interactive Weekly Schedule Grid */}
      <div className="ulima-surface overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <div className="min-w-[740px]">
            {/* Days Header */}
            <div className="grid grid-cols-[64px_repeat(6,minmax(0,1fr))] border-b border-gray-200 bg-[#F9FAFB]">
              <div className="flex items-center justify-center border-r border-gray-200 py-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                Hora
              </div>
              {DAY_NAMES.map((day, dIdx) => {
                const isFreeDay =
                  Boolean(activeSolution) && placedByDay[dIdx].length === 0;
                return (
                  <div
                    key={day}
                    className="flex items-center justify-between border-r border-gray-200 px-3 py-2.5 last:border-r-0"
                  >
                    <span className="text-xs font-bold text-[#111827]">
                      <span className="hidden sm:inline">{day}</span>
                      <span className="sm:hidden">{DAY_SHORT[dIdx]}</span>
                    </span>
                    {isFreeDay && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Libre
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Grid Body */}
            <div
              className="relative grid grid-cols-[64px_repeat(6,minmax(0,1fr))] bg-white"
              style={{ height: `${NUM_SLOTS * ROW_HEIGHT}px` }}
            >
              {/* Left Time Axis */}
              <div className="relative border-r border-gray-200 bg-[#F9FAFB]">
                {Array.from({ length: NUM_SLOTS }, (_, slot) => {
                  const isFullHour = slot % 2 === 0;
                  return (
                    <div
                      key={slot}
                      style={{ height: `${ROW_HEIGHT}px` }}
                      className={`flex items-start justify-end pr-2 font-mono text-[10px] ${
                        isFullHour
                          ? 'border-t border-gray-200 pt-0.5 font-medium text-gray-500'
                          : 'border-t border-dashed border-gray-100 text-transparent'
                      }`}
                    >
                      {slotToTime(slot)}
                    </div>
                  );
                })}
              </div>

              {/* 6 Day Columns */}
              {Array.from({ length: NUM_DAYS }, (_, day) => (
                <div
                  key={day}
                  className="relative border-r border-gray-200 last:border-r-0"
                >
                  {/* Interactive 30-min cells (click to toggle blocked_mask) */}
                  {Array.from({ length: NUM_SLOTS }, (_, slot) => {
                    const isBlocked = isSlotSet(blockedMask, day, slot);
                    const isOccupied = ((occupiedSlotsByDay[day] >>> 0) & (1 << slot)) !== 0;
                    const isFullHour = slot % 2 === 0;
                    const isEarlyOrLate = slot < 4 || slot >= 24;

                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => {
                          if (!isOccupied || isBlocked) {
                            onToggleBlockedSlot(day, slot);
                          }
                        }}
                        style={{ height: `${ROW_HEIGHT}px` }}
                        title={
                          isBlocked
                            ? `Desbloquear ${DAY_SHORT[day]} ${slotToTime(slot)}–${slotToTime(slot + 1)}`
                            : `Bloquear ${DAY_SHORT[day]} ${slotToTime(slot)}–${slotToTime(slot + 1)}`
                        }
                        className={`group block w-full text-left transition-colors ${
                          isFullHour
                            ? 'border-t border-gray-200/80'
                            : 'border-t border-dashed border-gray-100'
                        } ${
                          isBlocked
                            ? 'blocked-stripe border-b border-rose-200'
                            : isEarlyOrLate
                              ? 'bg-gray-50/75 hover:bg-rose-50'
                              : 'bg-white hover:bg-rose-50'
                        }`}
                      >
                        {isBlocked && (
                          <span className="flex h-full items-center justify-center gap-1 text-[9px] font-bold uppercase tracking-wider text-rose-600">
                            <Ban className="h-2.5 w-2.5" />
                            <span className="hidden md:inline">Bloqueado</span>
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Overlayed Class Blocks */}
                  {placedByDay[day].map(({ course, section, block }, idx) => {
                    const palette = getCoursePalette(course.color);
                    const top = block.startSlot * ROW_HEIGHT + 2;
                    const height = (block.endSlot - block.startSlot) * ROW_HEIGHT - 4;
                    const isCompact = block.endSlot - block.startSlot <= 2;

                    return (
                      <button
                        key={`${section.id}-${idx}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectSection(course, section);
                        }}
                        title={`Ver detalles de ${course.name} y reseñas de ${section.professor}`}
                        style={{
                          top: `${top}px`,
                          height: `${height}px`,
                          borderLeftWidth: '3.5px',
                          borderLeftColor: palette.accent,
                        }}
                        className={`pointer-events-auto absolute inset-x-1 z-10 flex cursor-pointer flex-col justify-between overflow-hidden rounded-lg border px-2 py-1.5 text-left shadow-sm transition hover:z-20 hover:shadow-md hover:ring-2 hover:ring-[#F26522]/40 ${palette.bg} ${palette.border}`}
                      >
                        <div className="w-full min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`truncate font-mono text-[10px] font-bold ${palette.text}`}>
                              {course.code} · {section.code}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] font-bold text-amber-600">
                              ★{section.professor_rating.toFixed(1)}
                            </span>
                          </div>
                          <p className={`truncate text-[11px] font-extrabold leading-tight ${palette.title}`}>
                            {course.name}
                          </p>
                          {!isCompact && (
                            <p className="mt-0.5 truncate text-[10px] font-medium text-[#4B5563]">
                              {section.professor}
                            </p>
                          )}
                        </div>

                        {!isCompact && (
                          <div className="flex w-full items-center justify-between gap-1 pt-0.5 text-[9px] text-[#4B5563]">
                            <span className="font-mono font-medium">
                              {slotToTime(block.startSlot)}–{slotToTime(block.endSlot)}
                            </span>
                            <span className="inline-flex items-center gap-0.5 rounded bg-white/80 px-1.5 py-0.5 font-semibold text-[#111827] ring-1 ring-gray-200/80">
                              {section.modality === 'Virtual' ? (
                                <Laptop className="h-2.5 w-2.5 text-sky-600" />
                              ) : (
                                <MapPin className="h-2.5 w-2.5 text-[#F26522]" />
                              )}
                              {section.classroom ?? section.modality}
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
