export type Modality = 'Presencial' | 'Virtual';

export type WeekMask = [number, number, number, number, number, number];

export interface TimeBlock {
  day: number; // 0 = Lunes .. 5 = Sábado
  startSlot: number; // 0 = 07:00 .. 29 = 21:30
  endSlot: number; // 1 = 07:30 .. 30 = 22:00 (exclusivo)
}

export interface Section {
  id: string;
  code: string;
  professor: string;
  professor_rating: number; // 1.0 - 5.0
  modality: Modality;
  classroom?: string;
  blocks: TimeBlock[];
  mask: WeekMask;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  color: string; // clave de paleta de color
  active: boolean;
  credits?: number;
  level?: number;
  category?: string; // 'O' (Obligatorio) | 'E' (Electivo)
  sections: Section[];
}

export interface Weights {
  weight_min_gaps: number; // 0 - 10
  weight_free_days: number; // 0 - 10
  weight_no_early: number; // 0 - 10
  weight_no_late: number; // 0 - 10
  weight_professor: number; // 0 - 10
}

export interface SolverInputPayload {
  courses: Array<{
    id: string;
    name: string;
    active: boolean;
    sections: Array<{
      id: string;
      code: string;
      professor: string;
      professor_rating: number;
      modality: Modality;
      mask: WeekMask;
    }>;
  }>;
  blocked_mask: WeekMask;
  weights: Weights;
}

export interface ScheduleSolution {
  rank: number;
  score: number;
  free_days: number;
  total_gap_hours: number;
  early_hours: number;
  late_hours: number;
  avg_professor_rating: number;
  section_ids: string[];
}

export interface SolverResult {
  status: 'ok' | 'infeasible' | 'empty' | 'error';
  error_message?: string;
  combinations_evaluated: number;
  branches_pruned: number;
  execution_time_ms: number;
  solutions: ScheduleSolution[];
}

export type EngineMode = 'loading' | 'wasm' | 'ts-fallback';

export interface OptiHoraExportSchema {
  version: number;
  exportedAt: string;
  courses: Course[];
  blocked_mask: WeekMask;
  weights: Weights;
}
