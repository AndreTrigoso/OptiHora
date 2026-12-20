import type { Weights } from '../types/schedule';

export const COURSE_PALETTES = [
  {
    key: 'orange',
    bg: 'bg-[#FFF4ED]',
    border: 'border-[#FDBA8C]',
    text: 'text-[#C2410C]',
    title: 'text-[#7C2D12]',
    dot: 'bg-[#F26522]',
    accent: '#F26522',
  },
  {
    key: 'indigo',
    bg: 'bg-indigo-50',
    border: 'border-indigo-200',
    text: 'text-indigo-700',
    title: 'text-indigo-950',
    dot: 'bg-indigo-500',
    accent: '#6366f1',
  },
  {
    key: 'emerald',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    text: 'text-emerald-700',
    title: 'text-emerald-950',
    dot: 'bg-emerald-500',
    accent: '#10b981',
  },
  {
    key: 'amber',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    text: 'text-amber-800',
    title: 'text-amber-950',
    dot: 'bg-amber-500',
    accent: '#f59e0b',
  },
  {
    key: 'rose',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    text: 'text-rose-700',
    title: 'text-rose-950',
    dot: 'bg-rose-500',
    accent: '#f43f5e',
  },
  {
    key: 'cyan',
    bg: 'bg-sky-50',
    border: 'border-sky-200',
    text: 'text-sky-700',
    title: 'text-sky-950',
    dot: 'bg-sky-500',
    accent: '#0ea5e9',
  },
  {
    key: 'violet',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    text: 'text-violet-700',
    title: 'text-violet-950',
    dot: 'bg-violet-500',
    accent: '#8b5cf6',
  },
  {
    key: 'pink',
    bg: 'bg-pink-50',
    border: 'border-pink-200',
    text: 'text-pink-700',
    title: 'text-pink-950',
    dot: 'bg-pink-500',
    accent: '#ec4899',
  },
] as const;

export function getCoursePalette(colorKey: string) {
  return COURSE_PALETTES.find((p) => p.key === colorKey) ?? COURSE_PALETTES[0];
}

export const DEFAULT_WEIGHTS: Weights = {
  weight_min_gaps: 8,
  weight_free_days: 7,
  weight_no_early: 6,
  weight_no_late: 5,
  weight_professor: 8,
};
