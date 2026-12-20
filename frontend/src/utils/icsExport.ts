import type { Course, ScheduleSolution, Section } from '../types/schedule';
import { START_HOUR } from './bitmask';

const ICS_DAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIcsLocalDateTime(date: Date): string {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}${pad2(date.getMinutes())}00`
  );
}

function formatIcsUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function getNextMonday(): Date {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const day = d.getDay(); // 0=Dom, 1=Lun .. 6=Sab
  const daysUntilMonday = day === 1 ? 0 : (8 - day) % 7;
  d.setDate(d.getDate() + daysUntilMonday);
  return d;
}

export function generateScheduleICS(
  courses: Course[],
  solution: ScheduleSolution,
  semesterWeeks = 16
): string {
  const sectionLookup = new Map<string, { course: Course; section: Section }>();
  for (const course of courses) {
    for (const section of course.sections) {
      sectionLookup.set(section.id, { course, section });
    }
  }

  const monday = getNextMonday();
  const dtStamp = formatIcsUtcStamp(new Date());

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OptiHora//Optimizador Matematico de Horarios//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:OptiHora - Horario Opción #${solution.rank}`,
  ];

  solution.section_ids.forEach((secId) => {
    const entry = sectionLookup.get(secId);
    if (!entry) return;
    const { course, section } = entry;

    section.blocks.forEach((block, blockIdx) => {
      const startDate = new Date(monday);
      startDate.setDate(monday.getDate() + block.day);
      const startTotalMin = START_HOUR * 60 + block.startSlot * 30;
      startDate.setHours(Math.floor(startTotalMin / 60), startTotalMin % 60, 0, 0);

      const endDate = new Date(monday);
      endDate.setDate(monday.getDate() + block.day);
      const endTotalMin = START_HOUR * 60 + block.endSlot * 30;
      endDate.setHours(Math.floor(endTotalMin / 60), endTotalMin % 60, 0, 0);

      const uid = `optihora-${solution.rank}-${section.id}-${block.day}-${blockIdx}@optihora.app`;
      const summary = `${course.code} - ${course.name} (${section.code})`;
      const description =
        `Profesor: ${section.professor} (★ ${section.professor_rating.toFixed(1)})\n` +
        `Modalidad: ${section.modality}\n` +
        `Sección: ${section.code}\n` +
        `Generado por OptiHora (Opción #${solution.rank})`;
      const location =
        section.modality === 'Virtual'
          ? 'Aula Virtual (Online)'
          : 'Campus Universitario (Presencial)';

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${uid}`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART:${formatIcsLocalDateTime(startDate)}`);
      lines.push(`DTEND:${formatIcsLocalDateTime(endDate)}`);
      lines.push(`RRULE:FREQ=WEEKLY;COUNT=${semesterWeeks};BYDAY=${ICS_DAY_CODES[block.day]}`);
      lines.push(`SUMMARY:${escapeIcsText(summary)}`);
      lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
      lines.push(`LOCATION:${escapeIcsText(location)}`);
      lines.push('STATUS:CONFIRMED');
      lines.push('END:VEVENT');
    });
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function downloadICS(courses: Course[], solution: ScheduleSolution): void {
  const icsContent = generateScheduleICS(courses, solution);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `OptiHora_Opcion_${solution.rank}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
