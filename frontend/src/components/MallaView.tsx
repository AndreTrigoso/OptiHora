import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  ExternalLink,
  GraduationCap,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';

export interface MallaCatalogEntry {
  id: string;
  name: string;
  plan?: string;
  maxCycle?: number;
  totalCredits?: number;
  electiveCreditsRequired?: number;
  electiveSlotsByCycle?: Record<string, number>;
  source?: string;
  file: string;
}

export interface MallaCourse {
  code: string;
  name: string;
  cycle: number; // 1..maxCycle (10 o 12 según carrera)
  credits: number;
  type: 'O' | 'E';
  prereqs: string[];
  minCredits?: number;
}

type CourseStatus = 'pending' | 'approved' | 'in_progress';

interface MallaViewProps {
  /** Códigos de cursos hábiles detectados en el .html de Mi ULima (sCoCurs) */
  eligibleCodes: Set<string>;
  hasUploadedUlima: boolean;
  /** Especialidad/carrera detectada en el .html de Mi ULima (sNoCmpEspc) */
  detectedSpecialty: string | null;
}

const STORAGE_PREFIX = 'optihora_malla_progress_v1_';

function normalizeLabel(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchCareerFromSpecialty(
  careers: MallaCatalogEntry[],
  specialty: string | null
): MallaCatalogEntry | null {
  if (!specialty || careers.length === 0) return null;
  const normSpec = normalizeLabel(specialty);
  if (!normSpec) return null;

  // 1. Coincidencia exacta o contención directa
  const exact = careers.find((c) => normalizeLabel(c.name) === normSpec);
  if (exact) return exact;

  const contained = careers.find((c) => {
    const cn = normalizeLabel(c.name);
    return normSpec.includes(cn) || cn.includes(normSpec);
  });
  if (contained) return contained;

  // 2. Coincidencia por tokens significativos
  const specTokens = new Set(
    normSpec.split(' ').filter((t) => t.length >= 4 && t !== 'carrera' && t !== 'ingenieria')
  );
  let best: MallaCatalogEntry | null = null;
  let bestHits = 0;
  for (const c of careers) {
    const cTokens = normalizeLabel(c.name)
      .split(' ')
      .filter((t) => t.length >= 4 && t !== 'ingenieria');
    const hits = cTokens.filter((t) => specTokens.has(t)).length;
    if (hits > bestHits) {
      bestHits = hits;
      best = c;
    }
  }
  return bestHits > 0 ? best : null;
}

function loadProgress(careerId: string): Record<string, CourseStatus> {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${careerId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, CourseStatus> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'approved' || v === 'in_progress') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveProgress(careerId: string, progress: Record<string, CourseStatus>): void {
  try {
    const toStore: Record<string, CourseStatus> = {};
    for (const [k, v] of Object.entries(progress)) {
      if (v === 'approved' || v === 'in_progress') {
        toStore[k] = v;
      }
    }
    window.localStorage.setItem(`${STORAGE_PREFIX}${careerId}`, JSON.stringify(toStore));
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}

export const MallaView: React.FC<MallaViewProps> = ({
  eligibleCodes,
  hasUploadedUlima,
  detectedSpecialty,
}) => {
  const [careers, setCareers] = useState<MallaCatalogEntry[]>([]);
  const [selectedCareerId, setSelectedCareerId] = useState<string>('');
  const [userPickedCareer, setUserPickedCareer] = useState(false);
  const [autoMatchedCareerId, setAutoMatchedCareerId] = useState<string | null>(null);

  const [careerMenuOpen, setCareerMenuOpen] = useState(false);
  const [careerQuery, setCareerQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [courses, setCourses] = useState<MallaCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [progress, setProgress] = useState<Record<string, CourseStatus>>({});
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);

  // Cerrar selector al hacer clic fuera
  useEffect(() => {
    if (!careerMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCareerMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, [careerMenuOpen]);

  // 1. Cargar catálogo de carreras desde /data/mallas/index.json
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/data/mallas/index.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = (await res.json()) as MallaCatalogEntry[];
        if (!mounted) return;
        setCareers(list);
      } catch {
        if (mounted) {
          setError('No se pudo cargar el catálogo de mallas curriculares.');
          setLoading(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Pre-seleccionar carrera automáticamente desde sNoCmpEspc (Mi ULima .html)
  useEffect(() => {
    if (careers.length === 0) return;
    const matched = matchCareerFromSpecialty(careers, detectedSpecialty);
    setAutoMatchedCareerId(matched?.id ?? null);

    if (matched && !userPickedCareer) {
      setSelectedCareerId(matched.id);
      return;
    }

    if (!selectedCareerId) {
      const defaultCareer =
        careers.find((c) => c.id === 'sistemas') ?? careers[0];
      setSelectedCareerId(defaultCareer.id);
    }
  }, [careers, detectedSpecialty, userPickedCareer, selectedCareerId]);

  const activeCareer = useMemo(
    () => careers.find((c) => c.id === selectedCareerId) ?? null,
    [careers, selectedCareerId]
  );

  const filteredCareers = useMemo(() => {
    const q = normalizeLabel(careerQuery);
    if (!q) return careers;
    return careers.filter((c) => normalizeLabel(c.name).includes(q));
  }, [careers, careerQuery]);

  // 2. Cargar malla de la carrera seleccionada + progreso de localStorage
  useEffect(() => {
    if (!activeCareer) return;
    let mounted = true;
    setLoading(true);
    setError(null);
    setHoveredCode(null);

    (async () => {
      try {
        const res = await fetch(`/data/mallas/${activeCareer.file}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as MallaCourse[];
        if (!mounted) return;
        setCourses(data);
        setProgress(loadProgress(activeCareer.id));
      } catch {
        if (mounted) {
          setError(`No se pudo cargar la malla de ${activeCareer.name}.`);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [activeCareer]);

  const updateProgress = (
    updater: (prev: Record<string, CourseStatus>) => Record<string, CourseStatus>
  ) => {
    setProgress((prev) => {
      const next = updater(prev);
      if (activeCareer) {
        saveProgress(activeCareer.id, next);
      }
      return next;
    });
  };

  const cycleStatus = (code: string) => {
    updateProgress((prev) => {
      const curr = prev[code] ?? 'pending';
      const nextStatus: CourseStatus =
        curr === 'pending'
          ? 'approved'
          : curr === 'approved'
            ? 'in_progress'
            : 'pending';
      return { ...prev, [code]: nextStatus };
    });
  };

  const toggleWholeCycleApproved = (cycleNum: number) => {
    const cycleCourses = courses.filter((c) => c.type === 'O' && c.cycle === cycleNum);
    if (cycleCourses.length === 0) return;
    const allApproved = cycleCourses.every((c) => progress[c.code] === 'approved');

    updateProgress((prev) => {
      const next = { ...prev };
      for (const c of cycleCourses) {
        next[c.code] = allApproved ? 'pending' : 'approved';
      }
      return next;
    });
  };

  const handleReset = () => {
    updateProgress(() => ({}));
  };

  // Mapas de cursos y dependencias
  const courseByCode = useMemo(() => {
    const map = new Map<string, MallaCourse>();
    for (const c of courses) map.set(c.code, c);
    return map;
  }, [courses]);

  const unlocksMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const c of courses) {
      for (const pre of c.prereqs) {
        if (!map.has(pre)) map.set(pre, new Set());
        map.get(pre)!.add(c.code);
      }
    }
    return map;
  }, [courses]);

  const mandatoryCourses = useMemo(
    () => courses.filter((c) => c.type === 'O'),
    [courses]
  );

  const electiveCourses = useMemo(
    () => courses.filter((c) => c.type === 'E'),
    [courses]
  );

  // Número dinámico de ciclos según los datos reales de la carrera (ej. 10 o 12 en Derecho/Psicología)
  const maxCycle = useMemo(() => {
    const fromCourses = courses.reduce((acc, c) => Math.max(acc, c.cycle || 0), 0);
    return Math.max(activeCareer?.maxCycle ?? 0, fromCourses, 10);
  }, [courses, activeCareer]);

  // Estadísticas de avance
  const stats = useMemo(() => {
    let mandatoryApprovedCredits = 0;
    let electiveApprovedCredits = 0;
    let inProgressCredits = 0;
    let approvedCount = 0;
    let inProgressCount = 0;

    for (const c of courses) {
      const st = progress[c.code] ?? 'pending';
      if (st === 'approved') {
        approvedCount++;
        if (c.type === 'O') mandatoryApprovedCredits += c.credits;
        else electiveApprovedCredits += c.credits;
      } else if (st === 'in_progress') {
        inProgressCount++;
        inProgressCredits += c.credits;
      }
    }

    const electiveCap = activeCareer?.electiveCreditsRequired ?? 21;
    const mandatoryTotalCredits = mandatoryCourses.reduce((a, c) => a + c.credits, 0);
    const totalTargetCredits =
      activeCareer?.totalCredits ?? mandatoryTotalCredits + electiveCap;

    const rawApprovedCredits = mandatoryApprovedCredits + electiveApprovedCredits;
    const graduationCredits =
      mandatoryApprovedCredits + Math.min(electiveApprovedCredits, electiveCap);
    const percent =
      totalTargetCredits > 0
        ? Math.min(100, Math.round((graduationCredits / totalTargetCredits) * 1000) / 10)
        : 0;

    return {
      rawApprovedCredits,
      graduationCredits,
      electiveApprovedCredits,
      electiveCap,
      inProgressCredits,
      totalTargetCredits,
      approvedCount,
      inProgressCount,
      percent,
    };
  }, [courses, mandatoryCourses, progress, activeCareer]);

  const getUnlockInfo = (course: MallaCourse) => {
    const missingPrereqs = course.prereqs.filter(
      (pre) => progress[pre] !== 'approved'
    );
    const missingCredits =
      course.minCredits !== undefined && stats.rawApprovedCredits < course.minCredits
        ? course.minCredits - stats.rawApprovedCredits
        : 0;
    return {
      unlocked: missingPrereqs.length === 0 && missingCredits === 0,
      missingPrereqs,
      missingCredits,
    };
  };

  const hoveredPrereqs = useMemo(() => {
    if (!hoveredCode) return new Set<string>();
    const c = courseByCode.get(hoveredCode);
    return new Set(c?.prereqs ?? []);
  }, [hoveredCode, courseByCode]);

  const hoveredUnlocks = useMemo(() => {
    if (!hoveredCode) return new Set<string>();
    return unlocksMap.get(hoveredCode) ?? new Set<string>();
  }, [hoveredCode, unlocksMap]);

  const renderCourseCard = (course: MallaCourse) => {
    const status: CourseStatus = progress[course.code] ?? 'pending';
    const { unlocked, missingPrereqs, missingCredits } = getUnlockInfo(course);
    const isEligible = hasUploadedUlima && eligibleCodes.has(course.code);

    const isHovered = hoveredCode === course.code;
    const isPrereqOfHovered = hoveredPrereqs.has(course.code);
    const isUnlockedByHovered = hoveredUnlocks.has(course.code);
    const isDimmed =
      Boolean(hoveredCode) &&
      !isHovered &&
      !isPrereqOfHovered &&
      !isUnlockedByHovered;

    let cardClasses = '';
    if (isPrereqOfHovered) {
      cardClasses =
        'border-amber-400 bg-amber-50 ring-2 ring-amber-400/80 shadow-md';
    } else if (isUnlockedByHovered) {
      cardClasses =
        'border-sky-400 bg-sky-50 ring-2 ring-sky-400/80 shadow-md';
    } else if (status === 'approved') {
      cardClasses =
        'border-emerald-400 bg-emerald-50/90 hover:border-emerald-500';
    } else if (status === 'in_progress') {
      cardClasses =
        'border-[#F26522] bg-[#FFF4ED] ring-1 ring-[#F26522]/30 hover:border-[#D95314]';
    } else if (unlocked) {
      cardClasses =
        'border-gray-200 bg-white hover:border-[#F26522] hover:shadow-sm';
    } else {
      cardClasses =
        'border-gray-200/80 bg-gray-100/85 opacity-70 hover:opacity-95 hover:border-gray-300';
    }

    const tooltipParts: string[] = [
      `${course.code} — ${course.name} (${course.credits} cr.)`,
    ];
    if (missingPrereqs.length > 0) {
      const names = missingPrereqs.map(
        (code) => courseByCode.get(code)?.name ?? code
      );
      tooltipParts.push(`Falta aprobar: ${names.join(', ')}`);
    }
    if (missingCredits > 0 && course.minCredits) {
      tooltipParts.push(
        `Requiere ${course.minCredits} cr. aprobados (te faltan ${missingCredits})`
      );
    }
    tooltipParts.push('Clic para cambiar: Pendiente → Aprobado → En curso');

    return (
      <button
        key={course.code}
        type="button"
        onClick={() => cycleStatus(course.code)}
        onMouseEnter={() => setHoveredCode(course.code)}
        onMouseLeave={() => setHoveredCode((curr) => (curr === course.code ? null : curr))}
        title={tooltipParts.join('\n')}
        className={`group relative flex w-full flex-col justify-between rounded-xl border p-2.5 text-left transition-all duration-150 ${cardClasses} ${
          isDimmed ? 'opacity-40' : ''
        }`}
      >
        {/* Top row: Code + Credits + Badges */}
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono text-[10px] font-bold text-[#4B5563]">
            {course.code}
          </span>
          <div className="flex items-center gap-1">
            {isPrereqOfHovered && (
              <span className="rounded bg-amber-500 px-1 py-0.5 text-[9px] font-bold text-white">
                Req
              </span>
            )}
            {isUnlockedByHovered && (
              <span className="rounded bg-sky-500 px-1 py-0.5 text-[9px] font-bold text-white">
                Abre
              </span>
            )}
            {isEligible && !isPrereqOfHovered && !isUnlockedByHovered && (
              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                Hábil
              </span>
            )}
            <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#111827] ring-1 ring-gray-200/90">
              {course.credits} cr
            </span>
          </div>
        </div>

        {/* Course Name */}
        <p className="mt-1.5 line-clamp-3 text-[11px] font-bold leading-snug text-[#111827]">
          {course.name}
        </p>

        {/* Bottom Status Footer */}
        <div className="mt-2 flex items-center justify-between gap-1 border-t border-black/5 pt-1.5 text-[10px]">
          {status === 'approved' ? (
            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
              <Check className="h-3 w-3 stroke-[3]" />
              Aprobado
            </span>
          ) : status === 'in_progress' ? (
            <span className="inline-flex items-center gap-1 font-bold text-[#D95314]">
              <Clock className="h-3 w-3" />
              En curso
            </span>
          ) : unlocked ? (
            <span className="font-semibold text-gray-500">Disponible</span>
          ) : (
            <span className="inline-flex items-center gap-1 font-medium text-gray-500">
              <Lock className="h-2.5 w-2.5" />
              {course.minCredits && missingPrereqs.length === 0
                ? `${course.minCredits} cr.`
                : 'Bloqueado'}
            </span>
          )}

          {course.prereqs.length > 0 && (
            <span className="font-mono text-[9px] text-gray-400">
              {course.prereqs.length} req
            </span>
          )}
        </div>
      </button>
    );
  };

  const electiveSlotsMap = activeCareer?.electiveSlotsByCycle ?? {};

  return (
    <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6">
      {/* Top Control & Progress Card */}
      <section className="ulima-surface rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* Searchable Career Selector */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF4ED] text-[#F26522] ring-1 ring-[#FFD6BF]">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <div ref={dropdownRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setCareerMenuOpen((o) => !o);
                      setCareerQuery('');
                    }}
                    className="inline-flex min-w-[230px] items-center justify-between gap-2 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-sm font-extrabold text-[#111827] transition hover:border-[#F26522] focus:border-[#F26522] focus:outline-none focus:ring-2 focus:ring-[#FFF4ED]"
                  >
                    <span className="truncate">
                      {activeCareer?.name ?? 'Seleccionar carrera'}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${
                        careerMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {careerMenuOpen && (
                    <div className="ulima-surface absolute left-0 z-40 mt-2 w-80 overflow-hidden rounded-xl shadow-elevated">
                      <div className="border-b border-gray-100 p-2">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                          <input
                            type="text"
                            autoFocus
                            value={careerQuery}
                            onChange={(e) => setCareerQuery(e.target.value)}
                            placeholder={`Buscar entre ${careers.length} carreras ULima...`}
                            className="w-full rounded-lg border border-gray-200 bg-[#F9FAFB] py-1.5 pl-8 pr-2.5 text-xs text-[#111827] placeholder-gray-400 outline-none focus:border-[#F26522] focus:bg-white"
                          />
                        </div>
                      </div>
                      <div className="max-h-72 overflow-y-auto p-1">
                        {filteredCareers.length === 0 ? (
                          <p className="px-3 py-4 text-center text-xs text-gray-400">
                            No se encontraron carreras.
                          </p>
                        ) : (
                          filteredCareers.map((career) => {
                            const isSelected = career.id === selectedCareerId;
                            const isAuto = career.id === autoMatchedCareerId;
                            return (
                              <button
                                key={career.id}
                                type="button"
                                onClick={() => {
                                  setSelectedCareerId(career.id);
                                  setUserPickedCareer(true);
                                  setCareerMenuOpen(false);
                                }}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition ${
                                  isSelected
                                    ? 'bg-[#FFF4ED] font-bold text-[#D95314]'
                                    : 'font-medium text-[#111827] hover:bg-gray-50'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate">{career.name}</p>
                                  <p className="text-[10px] font-normal text-[#4B5563]">
                                    {career.maxCycle ?? 10} ciclos · {career.totalCredits ?? 205} cr.
                                  </p>
                                </div>
                                {isAuto && (
                                  <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                                    Mi ULima
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {activeCareer?.plan && (
                  <span className="rounded-full border border-[#FFD6BF] bg-[#FFF4ED] px-2.5 py-0.5 text-[11px] font-bold text-[#D95314]">
                    {activeCareer.plan}
                  </span>
                )}

                {autoMatchedCareerId === selectedCareerId && (
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                    Pre-seleccionada desde tu .html
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                <span>Haz clic en cada curso para marcar tu avance.</span>
                {activeCareer?.source && (
                  <a
                    href={activeCareer.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#F26522] hover:underline"
                  >
                    Plan oficial ULima
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Reset Progress Button */}
          <button
            type="button"
            disabled={stats.approvedCount === 0 && stats.inProgressCount === 0}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reiniciar avance
          </button>
        </div>

        {/* Progress Bar & Metrics */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-xs font-bold text-[#111827]">
                Progreso de carrera
              </span>
              <span className="font-mono text-sm font-extrabold text-[#F26522]">
                {stats.percent.toFixed(1)}%
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#F26522] to-[#fb923c] transition-all duration-300"
                style={{ width: `${stats.percent}%` }}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4B5563]">
              <span>
                <strong className="font-mono text-[#111827]">
                  {stats.graduationCredits}
                </strong>{' '}
                / {stats.totalTargetCredits} créditos de egreso
                {stats.inProgressCredits > 0 && (
                  <span className="ml-2 font-semibold text-[#D95314]">
                    (+{stats.inProgressCredits} cr. en curso)
                  </span>
                )}
              </span>
              <span>
                Electivos:{' '}
                <strong className="font-mono text-[#111827]">
                  {stats.electiveApprovedCredits}
                </strong>{' '}
                / {stats.electiveCap} cr.
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
            <div className="rounded-xl border border-gray-200 bg-[#F9FAFB] px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                Aprobados
              </p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-emerald-700">
                {stats.approvedCount}
                <span className="text-xs font-normal text-[#4B5563]"> cursos</span>
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-[#F9FAFB] px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                En curso
              </p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-[#F26522]">
                {stats.inProgressCount}
                <span className="text-xs font-normal text-[#4B5563]"> cursos</span>
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-[#F9FAFB] px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#4B5563]">
                Restantes
              </p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-[#111827]">
                {Math.max(0, stats.totalTargetCredits - stats.graduationCredits)}
                <span className="text-xs font-normal text-[#4B5563]"> cr.</span>
              </p>
            </div>
          </div>
        </div>

        {/* Visual Legend */}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-100 pt-3.5 text-[11px] text-[#4B5563]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-emerald-400 bg-emerald-50" />
            Aprobado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-[#F26522] bg-[#FFF4ED]" />
            En curso
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-gray-300 bg-white" />
            Disponible
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-gray-300 bg-gray-100" />
            Bloqueado
          </span>
          <span className="hidden h-3.5 w-px bg-gray-200 sm:inline-block" />
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-amber-400 bg-amber-100" />
            Prerrequisito (hover)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-sky-400 bg-sky-100" />
            Desbloquea (hover)
          </span>
          {hasUploadedUlima && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[9px] font-bold">
                Hábil
              </span>
              Detectado en tu .html de Mi ULima
            </span>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="ulima-surface rounded-2xl p-10 text-center text-sm text-[#4B5563]">
          Cargando malla curricular...
        </div>
      ) : (
        <>
          {/* Dynamic 1..maxCycle Horizontal Grid */}
          <section className="ulima-surface rounded-2xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#111827]">
                Plan de Estudios por Ciclos (Nivel 1 al {maxCycle})
              </h2>
              <span className="text-[11px] text-[#4B5563]">
                Pasa el mouse sobre un curso para ver sus dependencias
              </span>
            </div>

            <div className="overflow-x-auto pb-2">
              <div
                className="grid gap-3"
                style={{
                  gridTemplateColumns: `repeat(${maxCycle}, minmax(152px, 1fr))`,
                  minWidth: `${maxCycle * 164}px`,
                }}
              >
                {Array.from({ length: maxCycle }, (_, idx) => {
                  const cycleNum = idx + 1;
                  const cycleCourses = mandatoryCourses.filter(
                    (c) => c.cycle === cycleNum
                  );
                  const cycleElectivesCount = electiveCourses.filter(
                    (c) => c.cycle === cycleNum
                  ).length;
                  const cycleCredits = cycleCourses.reduce(
                    (a, c) => a + c.credits,
                    0
                  );
                  const allApproved =
                    cycleCourses.length > 0 &&
                    cycleCourses.every((c) => progress[c.code] === 'approved');
                  const electiveSlots = electiveSlotsMap[String(cycleNum)] ?? 0;

                  return (
                    <div
                      key={cycleNum}
                      className="flex flex-col rounded-xl border border-gray-200/90 bg-[#F9FAFB] p-2.5"
                    >
                      {/* Cycle Header */}
                      <div className="mb-2.5 flex items-center justify-between border-b border-gray-200 pb-2">
                        <div>
                          <p className="text-xs font-extrabold text-[#111827]">
                            Ciclo {cycleNum}
                          </p>
                          <p className="font-mono text-[10px] text-[#4B5563]">
                            {cycleCredits} cr. oblig.
                          </p>
                        </div>
                        {cycleCourses.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleWholeCycleApproved(cycleNum)}
                            title={
                              allApproved
                                ? `Desmarcar todo el Ciclo ${cycleNum}`
                                : `Marcar todo el Ciclo ${cycleNum} como aprobado`
                            }
                            className={`rounded-lg p-1 transition ${
                              allApproved
                                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                : 'text-gray-400 hover:bg-gray-200/70 hover:text-gray-700'
                            }`}
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Cycle Courses */}
                      <div className="flex flex-1 flex-col gap-2">
                        {cycleCourses.map((course) => renderCourseCard(course))}

                        {electiveSlots > 0 && (
                          <div className="mt-auto rounded-lg border border-dashed border-[#FFD6BF] bg-[#FFF4ED]/60 px-2.5 py-2 text-center text-[10px] font-semibold text-[#D95314]">
                            + {electiveSlots}{' '}
                            {electiveSlots === 1 ? 'Electivo' : 'Electivos'} (
                            {electiveSlots * 3} cr.)
                          </div>
                        )}

                        {cycleCourses.length === 0 &&
                          electiveSlots === 0 &&
                          cycleElectivesCount > 0 && (
                            <div className="mt-auto rounded-lg border border-dashed border-[#FFD6BF] bg-[#FFF4ED]/60 px-2.5 py-3 text-center text-[10px] font-semibold text-[#D95314]">
                              {cycleElectivesCount} cursos electivos disponibles abajo
                            </div>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Official Electives Grid */}
          {electiveCourses.length > 0 && (
            <section className="ulima-surface rounded-2xl p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-[#F26522]" />
                  <h2 className="text-sm font-bold text-[#111827]">
                    Asignaturas Electivas ({electiveCourses.length})
                  </h2>
                  <span className="rounded-full bg-[#FFF4ED] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#D95314]">
                    {stats.electiveApprovedCredits} / {stats.electiveCap} cr. requeridos
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#4B5563]">
                  <Sparkles className="h-3.5 w-3.5 text-[#F26522]" />
                  Se desbloquean automáticamente al cumplir prerrequisitos y créditos mínimos
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {electiveCourses.map((course) => renderCourseCard(course))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
};
