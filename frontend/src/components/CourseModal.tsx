import React, { useState } from 'react';
import { ExternalLink, Plus, Search, Trash2, X } from 'lucide-react';
import { COURSE_PALETTES } from '../data/scheduleDefaults';
import { useUlimaProfs, type UlimaProfessor } from '../services/ulimaProfs';
import type { Course, Modality, Section, TimeBlock } from '../types/schedule';
import { blocksToMask, DAY_NAMES, NUM_SLOTS, slotToTime } from '../utils/bitmask';

interface CourseModalProps {
  initialCourse: Course | null;
  onClose: () => void;
  onSave: (course: Course) => void;
}

interface EditableSection {
  id: string;
  code: string;
  professor: string;
  professor_rating: number;
  modality: Modality;
  classroom?: string;
  blocks: TimeBlock[];
}

const SLOT_OPTIONS = Array.from({ length: NUM_SLOTS + 1 }, (_, i) => ({
  value: i,
  label: slotToTime(i),
}));

function makeEmptySection(courseCode: string, index: number): EditableSection {
  const letter = String.fromCharCode(65 + (index % 26));
  return {
    id: `${courseCode || 'CUR'}-${letter}-${Date.now().toString(36).slice(-3)}`,
    code: `Sec. ${letter}`,
    professor: '',
    professor_rating: 4.2,
    modality: 'Presencial',
    blocks: [{ day: 0, startSlot: 4, endSlot: 8 }],
  };
}

export const CourseModal: React.FC<CourseModalProps> = ({
  initialCourse,
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(initialCourse);

  const [code, setCode] = useState(initialCourse?.code ?? '');
  const [name, setName] = useState(initialCourse?.name ?? '');
  const [color, setColor] = useState(initialCourse?.color ?? COURSE_PALETTES[0].key);
  const [sections, setSections] = useState<EditableSection[]>(() => {
    if (initialCourse && initialCourse.sections.length > 0) {
      return initialCourse.sections.map((s) => ({
        id: s.id,
        code: s.code,
        professor: s.professor,
        professor_rating: s.professor_rating,
        modality: s.modality,
        classroom: s.classroom,
        blocks: s.blocks.map((b) => ({ ...b })),
      }));
    }
    return [makeEmptySection('CUR', 0)];
  });
  const [error, setError] = useState<string | null>(null);
  const [activeProfSecIdx, setActiveProfSecIdx] = useState<number | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const { count: catalogCount, search: searchProfs, findMatch: findProfMatch } = useUlimaProfs();

  const updateSection = (idx: number, patch: Partial<EditableSection>) => {
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const selectProfessor = (secIdx: number, prof: UlimaProfessor) => {
    updateSection(secIdx, {
      professor: prof.name,
      professor_rating: prof.rating_5,
    });
    setActiveProfSecIdx(null);
    setHighlightedIdx(0);
  };

  const addSection = () => {
    setSections((prev) => [...prev, makeEmptySection(code.trim() || 'CUR', prev.length)]);
  };

  const removeSection = (idx: number) => {
    setSections((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const addBlock = (secIdx: number) => {
    setSections((prev) =>
      prev.map((s, i) =>
        i === secIdx
          ? { ...s, blocks: [...s.blocks, { day: 2, startSlot: 4, endSlot: 8 }] }
          : s
      )
    );
  };

  const updateBlock = (secIdx: number, blockIdx: number, patch: Partial<TimeBlock>) => {
    setSections((prev) =>
      prev.map((s, i) => {
        if (i !== secIdx) return s;
        const blocks = s.blocks.map((b, bi) => {
          if (bi !== blockIdx) return b;
          const next = { ...b, ...patch };
          if (next.endSlot <= next.startSlot) {
            next.endSlot = Math.min(NUM_SLOTS, next.startSlot + 2);
          }
          return next;
        });
        return { ...s, blocks };
      })
    );
  };

  const removeBlock = (secIdx: number, blockIdx: number) => {
    setSections((prev) =>
      prev.map((s, i) => {
        if (i !== secIdx || s.blocks.length <= 1) return s;
        return { ...s, blocks: s.blocks.filter((_, bi) => bi !== blockIdx) };
      })
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    if (!cleanCode || !cleanName) {
      setError('Ingresa el código y nombre del curso.');
      return;
    }

    const finalSections: Section[] = [];
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      if (!s.code.trim()) {
        setError(`La sección #${i + 1} necesita un código (ej. Sec. A).`);
        return;
      }
      if (s.blocks.length === 0) {
        setError(`La sección ${s.code} debe tener al menos un bloque horario.`);
        return;
      }
      for (const b of s.blocks) {
        if (b.endSlot <= b.startSlot) {
          setError(`La hora de fin debe ser mayor que la de inicio en ${s.code}.`);
          return;
        }
      }
      const secId =
        s.id && isEditing
          ? s.id
          : `${cleanCode}-${s.code.replace(/\s+/g, '')}-${i + 1}-${Date.now().toString(36).slice(-3)}`;

      finalSections.push({
        id: secId,
        code: s.code.trim(),
        professor: s.professor.trim() || 'Por asignar',
        professor_rating: Math.max(1, Math.min(5, Number(s.professor_rating) || 3.5)),
        modality: s.modality,
        classroom: s.classroom,
        blocks: s.blocks,
        mask: blocksToMask(s.blocks),
      });
    }

    const course: Course = {
      id: initialCourse?.id ?? `${cleanCode}-${Date.now().toString(36).slice(-4)}`,
      code: cleanCode,
      name: cleanName,
      color,
      active: initialCourse?.active ?? true,
      credits: initialCourse?.credits,
      level: initialCourse?.level,
      category: initialCourse?.category,
      sections: finalSections,
    };

    onSave(course);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-[#111827]">
              {isEditing ? `Editar curso · ${initialCourse?.code}` : 'Nuevo Curso'}
            </h2>
            <p className="text-xs text-[#4B5563]">
              Define las secciones disponibles, docentes (MisProfesores) y bloques horarios.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            {/* Course Metadata */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  Código
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ej. CS301"
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-[#111827] placeholder-gray-400 outline-none focus:border-[#F26522] focus:ring-2 focus:ring-[#FFF4ED]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  Nombre del curso
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Algoritmos Avanzados"
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-[#111827] placeholder-gray-400 outline-none focus:border-[#F26522] focus:ring-2 focus:ring-[#FFF4ED]"
                />
              </div>
            </div>

            {/* Color Picker */}
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                Color en la grilla
              </label>
              <div className="flex flex-wrap gap-2">
                {COURSE_PALETTES.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setColor(p.key)}
                    className={`flex h-7 w-7 items-center justify-center rounded-full border transition ${
                      color === p.key
                        ? 'scale-110 border-gray-900 ring-2 ring-[#F26522]/40'
                        : 'border-gray-200 opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: p.accent }}
                    title={p.key}
                  />
                ))}
              </div>
            </div>

            {/* Sections Editor */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#4B5563]">
                  Secciones ({sections.length})
                </h3>
                <button
                  type="button"
                  onClick={addSection}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FFD6BF] bg-[#FFF4ED] px-2.5 py-1 text-xs font-bold text-[#D95314] transition hover:bg-[#FFE8D9]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar sección
                </button>
              </div>

              {sections.map((sec, sIdx) => {
                const suggestions =
                  activeProfSecIdx === sIdx ? searchProfs(sec.professor, 8) : [];
                const matchedProf = findProfMatch(sec.professor);

                return (
                  <div
                    key={sec.id}
                    className="space-y-3 rounded-xl border border-gray-200 bg-[#F9FAFB] p-3.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={sec.code}
                        onChange={(e) => updateSection(sIdx, { code: e.target.value })}
                        placeholder="Sec. A"
                        className="w-24 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] outline-none focus:border-[#F26522]"
                      />
                      <div className="relative min-w-[180px] flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={sec.professor}
                          onFocus={() => {
                            setActiveProfSecIdx(sIdx);
                            setHighlightedIdx(0);
                          }}
                          onBlur={() => {
                            window.setTimeout(() => {
                              setActiveProfSecIdx((curr) => (curr === sIdx ? null : curr));
                            }, 120);
                          }}
                          onChange={(e) => {
                            updateSection(sIdx, { professor: e.target.value });
                            setActiveProfSecIdx(sIdx);
                            setHighlightedIdx(0);
                          }}
                          onKeyDown={(e) => {
                            if (suggestions.length === 0) return;
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setHighlightedIdx((prev) => (prev + 1) % suggestions.length);
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setHighlightedIdx(
                                (prev) => (prev - 1 + suggestions.length) % suggestions.length
                              );
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              const chosen = suggestions[highlightedIdx] ?? suggestions[0];
                              if (chosen) selectProfessor(sIdx, chosen);
                            } else if (e.key === 'Escape') {
                              setActiveProfSecIdx(null);
                            }
                          }}
                          placeholder={
                            catalogCount > 0
                              ? `Buscar profesor ULima (${catalogCount.toLocaleString('es-ES')})...`
                              : 'Nombre del profesor'
                          }
                          autoComplete="off"
                          className="w-full rounded-lg border border-gray-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#111827] placeholder-gray-400 outline-none focus:border-[#F26522]"
                        />

                        {activeProfSecIdx === sIdx && suggestions.length > 0 && (
                          <div className="absolute left-0 right-0 z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-xl">
                            {suggestions.map((prof, pIdx) => (
                              <div
                                key={prof.id}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  selectProfessor(sIdx, prof);
                                }}
                                onMouseEnter={() => setHighlightedIdx(pIdx)}
                                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition ${
                                  pIdx === highlightedIdx
                                    ? 'bg-[#FFF4ED] text-[#111827]'
                                    : 'text-[#111827] hover:bg-gray-50'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold">{prof.name}</p>
                                  <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[#4B5563]">
                                    <span className="font-mono font-bold text-amber-600">
                                      ★ {prof.rating_5.toFixed(1)} / 5
                                    </span>
                                    <span>·</span>
                                    <span>
                                      {prof.reviews} {prof.reviews === 1 ? 'eval' : 'evals'}
                                    </span>
                                  </div>
                                </div>
                                <a
                                  href={prof.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  title="Ver perfil en MisProfesores"
                                  className="shrink-0 rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-[#F26522]"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2 py-1">
                        <span className="text-xs text-amber-500">★</span>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          step={0.1}
                          value={sec.professor_rating}
                          onChange={(e) =>
                            updateSection(sIdx, {
                              professor_rating: parseFloat(e.target.value) || 3.0,
                            })
                          }
                          className="w-12 bg-transparent font-mono text-xs font-semibold text-[#111827] outline-none"
                        />
                      </div>
                      <select
                        value={sec.modality}
                        onChange={(e) =>
                          updateSection(sIdx, { modality: e.target.value as Modality })
                        }
                        className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-[#111827] outline-none focus:border-[#F26522]"
                      >
                        <option value="Presencial">Presencial</option>
                        <option value="Virtual">Virtual</option>
                      </select>
                      <button
                        type="button"
                        disabled={sections.length <= 1}
                        onClick={() => removeSection(sIdx)}
                        className="rounded-lg p-1.5 text-gray-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                        title="Eliminar sección"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {matchedProf && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#FFD6BF] bg-[#FFF4ED] px-2.5 py-1 text-[11px]">
                        <span className="text-[#9A3412]">
                          Catálogo ULima: <strong>★ {matchedProf.rating_5.toFixed(1)}/5</strong> ({matchedProf.reviews}{' '}
                          {matchedProf.reviews === 1 ? 'eval' : 'evals'})
                        </span>
                        <a
                          href={matchedProf.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-[#D95314] transition hover:underline"
                        >
                          MisProfesores
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}

                    {/* Time Blocks for Section */}
                    <div className="space-y-2 border-t border-gray-200 pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#4B5563]">
                          Bloques horarios
                        </span>
                        <button
                          type="button"
                          onClick={() => addBlock(sIdx)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F26522] hover:text-[#D95314]"
                        >
                          <Plus className="h-3 w-3" />
                          Añadir día/bloque
                        </button>
                      </div>

                      {sec.blocks.map((blk, bIdx) => (
                        <div key={bIdx} className="flex flex-wrap items-center gap-2">
                          <select
                            value={blk.day}
                            onChange={(e) =>
                              updateBlock(sIdx, bIdx, { day: Number(e.target.value) })
                            }
                            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs text-[#111827] outline-none focus:border-[#F26522]"
                          >
                            {DAY_NAMES.map((dayName, dIdx) => (
                              <option key={dayName} value={dIdx}>
                                {dayName}
                              </option>
                            ))}
                          </select>

                          <select
                            value={blk.startSlot}
                            onChange={(e) =>
                              updateBlock(sIdx, bIdx, { startSlot: Number(e.target.value) })
                            }
                            className="rounded-lg border border-gray-300 bg-white px-2 py-1 font-mono text-xs text-[#111827] outline-none focus:border-[#F26522]"
                          >
                            {SLOT_OPTIONS.slice(0, -1).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          <span className="text-xs text-gray-400">a</span>

                          <select
                            value={blk.endSlot}
                            onChange={(e) =>
                              updateBlock(sIdx, bIdx, { endSlot: Number(e.target.value) })
                            }
                            className="rounded-lg border border-gray-300 bg-white px-2 py-1 font-mono text-xs text-[#111827] outline-none focus:border-[#F26522]"
                          >
                            {SLOT_OPTIONS.filter((opt) => opt.value > blk.startSlot).map(
                              (opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              )
                            )}
                          </select>

                          {sec.blocks.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeBlock(sIdx, bIdx)}
                              className="rounded-md p-1 text-gray-400 transition hover:bg-rose-50 hover:text-rose-600"
                              title="Quitar bloque"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-gray-200 bg-[#F9FAFB] px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#F26522] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#D95314]"
            >
              {isEditing ? 'Guardar cambios' : 'Crear curso'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
