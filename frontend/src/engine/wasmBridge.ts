import type {
  EngineMode,
  ScheduleSolution,
  SolverInputPayload,
  SolverResult,
  WeekMask,
  Weights,
} from '../types/schedule';

// ---------------------------------------------------------------------------
// Tipos del módulo Emscripten (embind)
// ---------------------------------------------------------------------------
interface OptiHoraWasmModule {
  solve_schedule_json: (inputJson: string) => string;
}

type CreateModuleFn = (opts?: {
  locateFile?: (path: string, prefix?: string) => string;
}) => Promise<OptiHoraWasmModule>;

let wasmModule: OptiHoraWasmModule | null = null;
let engineMode: EngineMode = 'loading';
let initPromise: Promise<EngineMode> | null = null;

// ---------------------------------------------------------------------------
// Detección e inicialización asíncrona del motor WebAssembly en /public/wasm/
// ---------------------------------------------------------------------------
async function assetExistsAndNotHtml(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    // Vite dev server y SPA rewrites devuelven text/html (index.html) para rutas inexistentes
    if (contentType.includes('text/html')) return false;
    return true;
  } catch {
    return false;
  }
}

export async function initEngine(): Promise<EngineMode> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const jsUrl = '/wasm/optihora_engine.js';
      const wasmUrl = '/wasm/optihora_engine.wasm';

      const [hasJs, hasWasm] = await Promise.all([
        assetExistsAndNotHtml(jsUrl),
        assetExistsAndNotHtml(wasmUrl),
      ]);

      if (!hasJs || !hasWasm) {
        engineMode = 'ts-fallback';
        return engineMode;
      }

      const wasmJsUrl = new URL('/wasm/optihora_engine.js', window.location.origin).href;
      const mod = (await import(/* @vite-ignore */ wasmJsUrl)) as {
        default?: CreateModuleFn;
        createOptiHoraModule?: CreateModuleFn;
      };

      const createModule = mod.default ?? mod.createOptiHoraModule;
      if (typeof createModule !== 'function') {
        engineMode = 'ts-fallback';
        return engineMode;
      }

      const instance = await createModule({
        locateFile: (path: string) => `/wasm/${path}`,
      });

      if (typeof instance?.solve_schedule_json === 'function') {
        wasmModule = instance;
        engineMode = 'wasm';
        return engineMode;
      }
    } catch {
      // Fallback limpio al motor TypeScript equivalente
    }

    wasmModule = null;
    engineMode = 'ts-fallback';
    return engineMode;
  })();

  return initPromise;
}

export function getEngineMode(): EngineMode {
  return engineMode;
}

// ---------------------------------------------------------------------------
// Fallback equivalente en TypeScript (misma lógica Bitmasks + MRV + B&B)
// ---------------------------------------------------------------------------
const NUM_DAYS = 6;
const EARLY_MASK = 0x0000000f; // 07:00 - 09:00 (bits 0..3)
const LATE_MASK = 0x3f000000; // 19:00 - 22:00 (bits 24..29)
const VALID_DAY_MASK = 0x3fffffff; // bits 0..29

function popcount32(x: number): number {
  let v = x >>> 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24) & 0xff;
}

function ctz32(x: number): number {
  const v = x >>> 0;
  if (v === 0) return 32;
  return 31 - Math.clz32(v & -v);
}

function hasConflict(a: WeekMask, b: WeekMask): boolean {
  return (
    (((a[0] & b[0]) |
      (a[1] & b[1]) |
      (a[2] & b[2]) |
      (a[3] & b[3]) |
      (a[4] & b[4]) |
      (a[5] & b[5])) >>>
      0) !== 0
  );
}

function mergeMasks(a: WeekMask, b: WeekMask): WeekMask {
  return [
    (a[0] | b[0]) >>> 0,
    (a[1] | b[1]) >>> 0,
    (a[2] | b[2]) >>> 0,
    (a[3] | b[3]) >>> 0,
    (a[4] | b[4]) >>> 0,
    (a[5] | b[5]) >>> 0,
  ];
}

function countFreeDays(m: WeekMask): number {
  let free = 0;
  for (let d = 0; d < NUM_DAYS; d++) {
    if ((m[d] >>> 0) === 0) free++;
  }
  return free;
}

function countEarlySlots(m: WeekMask): number {
  let total = 0;
  for (let d = 0; d < NUM_DAYS; d++) {
    total += popcount32(m[d] & EARLY_MASK);
  }
  return total;
}

function countLateSlots(m: WeekMask): number {
  let total = 0;
  for (let d = 0; d < NUM_DAYS; d++) {
    total += popcount32(m[d] & LATE_MASK);
  }
  return total;
}

function computeGapHours(m: WeekMask): number {
  let totalGapSlots = 0;
  for (let d = 0; d < NUM_DAYS; d++) {
    const day = m[d] >>> 0;
    if (day === 0) continue;
    const firstBit = ctz32(day);
    const lastBit = 31 - Math.clz32(day);
    const span = lastBit - firstBit + 1;
    const classSlots = popcount32(day);
    totalGapSlots += span - classSlots;
  }
  return totalGapSlots * 0.5;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function computeScore(
  w: Weights,
  freeDays: number,
  totalGapHours: number,
  earlyHours: number,
  lateHours: number,
  avgRating: number
): number {
  return (
    100.0 +
    w.weight_free_days * (freeDays * 15.0) +
    w.weight_professor * (avgRating * 12.0) -
    w.weight_min_gaps * (totalGapHours * 5.0) -
    w.weight_no_early * (earlyHours * 4.0) -
    w.weight_no_late * (lateHours * 4.0)
  );
}

interface PreparedSection {
  id: string;
  rating: number;
  mask: WeekMask;
  earlySlots: number;
  lateSlots: number;
  heuristicScore: number;
}

interface PreparedCourse {
  id: string;
  sections: PreparedSection[];
  maxRating: number;
  minEarlySlots: number;
  minLateSlots: number;
}

function solveScheduleJsonTS(inputJson: string): string {
  const tStart = performance.now();
  try {
    const input = JSON.parse(inputJson) as SolverInputPayload;

    const w: Weights = {
      weight_min_gaps: clamp(input.weights?.weight_min_gaps ?? 5, 0, 10),
      weight_free_days: clamp(input.weights?.weight_free_days ?? 5, 0, 10),
      weight_no_early: clamp(input.weights?.weight_no_early ?? 5, 0, 10),
      weight_no_late: clamp(input.weights?.weight_no_late ?? 5, 0, 10),
      weight_professor: clamp(input.weights?.weight_professor ?? 5, 0, 10),
    };

    const blocked: WeekMask = [0, 0, 0, 0, 0, 0];
    if (Array.isArray(input.blocked_mask)) {
      for (let d = 0; d < NUM_DAYS; d++) {
        blocked[d] = ((input.blocked_mask[d] ?? 0) >>> 0) & VALID_DAY_MASK;
      }
    }

    let combinationsEvaluated = 0;
    let branchesPruned = 0;

    const activeCourses: PreparedCourse[] = [];

    for (const course of input.courses ?? []) {
      if (!course.active) continue;

      const sections: PreparedSection[] = [];
      let maxRating = 0;
      let minEarlySlots = Number.POSITIVE_INFINITY;
      let minLateSlots = Number.POSITIVE_INFINITY;

      for (const sec of course.sections ?? []) {
        const cleanMask: WeekMask = [
          ((sec.mask?.[0] ?? 0) >>> 0) & VALID_DAY_MASK,
          ((sec.mask?.[1] ?? 0) >>> 0) & VALID_DAY_MASK,
          ((sec.mask?.[2] ?? 0) >>> 0) & VALID_DAY_MASK,
          ((sec.mask?.[3] ?? 0) >>> 0) & VALID_DAY_MASK,
          ((sec.mask?.[4] ?? 0) >>> 0) & VALID_DAY_MASK,
          ((sec.mask?.[5] ?? 0) >>> 0) & VALID_DAY_MASK,
        ];

        if (hasConflict(cleanMask, blocked)) {
          branchesPruned++;
          continue;
        }

        const rating = clamp(sec.professor_rating ?? 3.0, 1.0, 5.0);
        const earlySlots = countEarlySlots(cleanMask);
        const lateSlots = countLateSlots(cleanMask);

        const heuristicScore =
          w.weight_professor * rating * 12.0 -
          w.weight_no_early * (earlySlots * 0.5 * 4.0) -
          w.weight_no_late * (lateSlots * 0.5 * 4.0) -
          w.weight_min_gaps * (computeGapHours(cleanMask) * 2.0);

        maxRating = Math.max(maxRating, rating);
        minEarlySlots = Math.min(minEarlySlots, earlySlots);
        minLateSlots = Math.min(minLateSlots, lateSlots);

        sections.push({
          id: sec.id,
          rating,
          mask: cleanMask,
          earlySlots,
          lateSlots,
          heuristicScore,
        });
      }

      if (sections.length === 0) {
        const result: SolverResult = {
          status: 'infeasible',
          combinations_evaluated: combinationsEvaluated,
          branches_pruned: branchesPruned,
          execution_time_ms: Number((performance.now() - tStart).toFixed(4)),
          solutions: [],
        };
        return JSON.stringify(result);
      }

      sections.sort((a, b) => {
        if (Math.abs(a.heuristicScore - b.heuristicScore) > 1e-9) {
          return b.heuristicScore - a.heuristicScore;
        }
        return a.id.localeCompare(b.id);
      });

      activeCourses.push({
        id: course.id,
        sections,
        maxRating,
        minEarlySlots,
        minLateSlots,
      });
    }

    if (activeCourses.length === 0) {
      const result: SolverResult = {
        status: 'empty',
        combinations_evaluated: 0,
        branches_pruned: 0,
        execution_time_ms: Number((performance.now() - tStart).toFixed(4)),
        solutions: [],
      };
      return JSON.stringify(result);
    }

    // Heurística MRV: ordenar cursos por # de secciones ascendente
    activeCourses.sort((a, b) => {
      if (a.sections.length !== b.sections.length) {
        return a.sections.length - b.sections.length;
      }
      return a.id.localeCompare(b.id);
    });

    const n = activeCourses.length;
    const invN = 1.0 / n;

    // Cotas de sufijo admisibles para poda Branch & Bound
    const suffixMaxRating = new Float64Array(n + 1);
    const suffixMinEarly = new Int32Array(n + 1);
    const suffixMinLate = new Int32Array(n + 1);

    for (let i = n - 1; i >= 0; i--) {
      suffixMaxRating[i] = suffixMaxRating[i + 1] + activeCourses[i].maxRating;
      suffixMinEarly[i] = suffixMinEarly[i + 1] + activeCourses[i].minEarlySlots;
      suffixMinLate[i] = suffixMinLate[i + 1] + activeCourses[i].minLateSlots;
    }

    const TOP_K = 3;
    const topSolutions: ScheduleSolution[] = [];
    const currentIds: string[] = new Array(n);

    const tryInsertTopK = (cand: ScheduleSolution) => {
      const candKey = [...cand.section_ids].sort().join('|');
      for (const existing of topSolutions) {
        if ([...existing.section_ids].sort().join('|') === candKey) {
          return;
        }
      }
      topSolutions.push(cand);
      topSolutions.sort((a, b) => {
        if (Math.abs(a.score - b.score) > 1e-9) return b.score - a.score;
        if (a.free_days !== b.free_days) return b.free_days - a.free_days;
        if (Math.abs(a.total_gap_hours - b.total_gap_hours) > 1e-9) {
          return a.total_gap_hours - b.total_gap_hours;
        }
        return b.avg_professor_rating - a.avg_professor_rating;
      });
      if (topSolutions.length > TOP_K) {
        topSolutions.pop();
      }
    };

    const dfs = (
      depth: number,
      currentMask: WeekMask,
      currentRatingSum: number,
      currentEarlySlots: number,
      currentLateSlots: number
    ) => {
      if (depth === n) {
        combinationsEvaluated++;
        const freeDays = countFreeDays(currentMask);
        const gapHours = computeGapHours(currentMask);
        const earlyHours = currentEarlySlots * 0.5;
        const lateHours = currentLateSlots * 0.5;
        const avgRating = currentRatingSum * invN;
        const score = computeScore(w, freeDays, gapHours, earlyHours, lateHours, avgRating);

        if (
          topSolutions.length < TOP_K ||
          score > topSolutions[topSolutions.length - 1].score + 1e-9
        ) {
          tryInsertTopK({
            rank: 0,
            score,
            free_days: freeDays,
            total_gap_hours: gapHours,
            early_hours: earlyHours,
            late_hours: lateHours,
            avg_professor_rating: avgRating,
            section_ids: [...currentIds],
          });
        }
        return;
      }

      if (topSolutions.length === TOP_K) {
        const maxPossibleFreeDays = countFreeDays(currentMask);
        const maxPossibleAvgRating = (currentRatingSum + suffixMaxRating[depth]) * invN;
        const minPossibleEarlyHours = (currentEarlySlots + suffixMinEarly[depth]) * 0.5;
        const minPossibleLateHours = (currentLateSlots + suffixMinLate[depth]) * 0.5;

        const upperBound = computeScore(
          w,
          maxPossibleFreeDays,
          0.0,
          minPossibleEarlyHours,
          minPossibleLateHours,
          maxPossibleAvgRating
        );

        if (upperBound < topSolutions[topSolutions.length - 1].score - 1e-9) {
          branchesPruned++;
          return;
        }
      }

      const sections = activeCourses[depth].sections;
      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        if (hasConflict(currentMask, sec.mask)) {
          branchesPruned++;
          continue;
        }

        const nextMask = mergeMasks(currentMask, sec.mask);
        currentIds[depth] = sec.id;
        dfs(
          depth + 1,
          nextMask,
          currentRatingSum + sec.rating,
          currentEarlySlots + sec.earlySlots,
          currentLateSlots + sec.lateSlots
        );
      }
    };

    dfs(0, [0, 0, 0, 0, 0, 0], 0, 0, 0);

    topSolutions.forEach((sol, idx) => {
      sol.rank = idx + 1;
    });

    const result: SolverResult = {
      status: topSolutions.length === 0 ? 'infeasible' : 'ok',
      combinations_evaluated: combinationsEvaluated,
      branches_pruned: branchesPruned,
      execution_time_ms: Number((performance.now() - tStart).toFixed(4)),
      solutions: topSolutions,
    };
    return JSON.stringify(result);
  } catch (err) {
    const result: SolverResult = {
      status: 'error',
      error_message: err instanceof Error ? err.message : 'Error inesperado en el solver TS',
      combinations_evaluated: 0,
      branches_pruned: 0,
      execution_time_ms: Number((performance.now() - tStart).toFixed(4)),
      solutions: [],
    };
    return JSON.stringify(result);
  }
}

// ---------------------------------------------------------------------------
// API unificada usada por el frontend
// ---------------------------------------------------------------------------
export async function optimizeSchedule(
  payload: SolverInputPayload
): Promise<{ result: SolverResult; engine: EngineMode }> {
  const mode = await initEngine();
  const inputJson = JSON.stringify(payload);

  if (mode === 'wasm' && wasmModule) {
    try {
      const outputJson = wasmModule.solve_schedule_json(inputJson);
      const parsed = JSON.parse(outputJson) as SolverResult;
      console.debug(
        `[OptiHora] WASM solved in ${parsed.execution_time_ms.toFixed(2)} ms (${parsed.combinations_evaluated} eval, ${parsed.branches_pruned} pruned)`
      );
      return { result: parsed, engine: 'wasm' };
    } catch {
      // Si el módulo WASM falla en tiempo de ejecución, degradar limpiamente a TS
      const outputJson = solveScheduleJsonTS(inputJson);
      const parsed = JSON.parse(outputJson) as SolverResult;
      console.debug(
        `[OptiHora] TS fallback solved in ${parsed.execution_time_ms.toFixed(2)} ms`
      );
      return { result: parsed, engine: 'ts-fallback' };
    }
  }

  const outputJson = solveScheduleJsonTS(inputJson);
  const parsed = JSON.parse(outputJson) as SolverResult;
  console.debug(
    `[OptiHora] TS fallback solved in ${parsed.execution_time_ms.toFixed(2)} ms`
  );
  return { result: parsed, engine: 'ts-fallback' };
}
