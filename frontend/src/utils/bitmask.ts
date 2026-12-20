import type { TimeBlock, WeekMask } from '../types/schedule';

export const NUM_DAYS = 6;
export const NUM_SLOTS = 30; // 07:00 .. 22:00 en bloques de 30 min
export const START_HOUR = 7;

export const DAY_NAMES = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export const DAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

export const EMPTY_WEEK_MASK = (): WeekMask => [0, 0, 0, 0, 0, 0];

export function slotToTime(slot: number): string {
  const totalMinutes = START_HOUR * 60 + slot * 30;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function hourToSlot(hour: number): number {
  return Math.max(0, Math.min(NUM_SLOTS, Math.round((hour - START_HOUR) * 2)));
}

export function makeDayMask(startSlot: number, endSlot: number): number {
  const s = Math.max(0, Math.min(NUM_SLOTS, startSlot));
  const e = Math.max(0, Math.min(NUM_SLOTS, endSlot));
  let mask = 0;
  for (let i = s; i < e; i++) {
    mask |= 1 << i;
  }
  return mask >>> 0;
}

export function blocksToMask(blocks: TimeBlock[]): WeekMask {
  const mask: WeekMask = [0, 0, 0, 0, 0, 0];
  for (const b of blocks) {
    if (b.day >= 0 && b.day < NUM_DAYS) {
      mask[b.day] = (mask[b.day] | makeDayMask(b.startSlot, b.endSlot)) >>> 0;
    }
  }
  return mask;
}

export function maskToBlocks(mask: WeekMask): TimeBlock[] {
  const blocks: TimeBlock[] = [];
  for (let d = 0; d < NUM_DAYS; d++) {
    const dayMask = mask[d] >>> 0;
    let s = 0;
    while (s < NUM_SLOTS) {
      if ((dayMask & (1 << s)) !== 0) {
        const start = s;
        while (s < NUM_SLOTS && (dayMask & (1 << s)) !== 0) {
          s++;
        }
        blocks.push({ day: d, startSlot: start, endSlot: s });
      } else {
        s++;
      }
    }
  }
  return blocks;
}

export function isSlotSet(mask: WeekMask, day: number, slot: number): boolean {
  if (day < 0 || day >= NUM_DAYS || slot < 0 || slot >= NUM_SLOTS) return false;
  return ((mask[day] >>> 0) & (1 << slot)) !== 0;
}

export function toggleSlotInMask(mask: WeekMask, day: number, slot: number): WeekMask {
  const next: WeekMask = [...mask];
  if (day >= 0 && day < NUM_DAYS && slot >= 0 && slot < NUM_SLOTS) {
    next[day] = ((next[day] >>> 0) ^ (1 << slot)) >>> 0;
  }
  return next;
}

export function countBlockedSlots(mask: WeekMask): number {
  let count = 0;
  for (let d = 0; d < NUM_DAYS; d++) {
    let x = mask[d] >>> 0;
    while (x !== 0) {
      x &= x - 1;
      count++;
    }
  }
  return count;
}

export function formatBlockLabel(block: TimeBlock): string {
  return `${DAY_SHORT[block.day]} ${slotToTime(block.startSlot)}–${slotToTime(block.endSlot)}`;
}
