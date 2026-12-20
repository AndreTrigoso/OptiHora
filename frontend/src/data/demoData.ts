import type { Course, Modality, Section, TimeBlock, Weights } from '../types/schedule';
import { blocksToMask, hourToSlot } from '../utils/bitmask';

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

function b(day: number, startHour: number, endHour: number): TimeBlock {
  return {
    day,
    startSlot: hourToSlot(startHour),
    endSlot: hourToSlot(endHour),
  };
}

function makeSection(
  id: string,
  code: string,
  professor: string,
  professor_rating: number,
  modality: Modality,
  blocks: TimeBlock[]
): Section {
  return {
    id,
    code,
    professor,
    professor_rating,
    modality,
    blocks,
    mask: blocksToMask(blocks),
  };
}

export const DEFAULT_WEIGHTS: Weights = {
  weight_min_gaps: 8,
  weight_free_days: 7,
  weight_no_early: 6,
  weight_no_late: 5,
  weight_professor: 8,
};

export function createDemoCourses(): Course[] {
  return [
    {
      id: 'CS301',
      code: 'CS301',
      name: 'Algoritmos Avanzados',
      color: 'indigo',
      active: true,
      sections: [
        makeSection('CS301-A', 'Sec. A', 'Dr. Alejandro Morales', 4.9, 'Presencial', [
          b(0, 9.0, 11.0),
          b(2, 9.0, 11.0),
        ]),
        makeSection('CS301-B', 'Sec. B', 'Ing. Patricia Vega', 4.3, 'Presencial', [
          b(0, 7.0, 9.0),
          b(2, 7.0, 9.0),
        ]),
        makeSection('CS301-C', 'Sec. C', 'Dr. Roberto Salinas', 4.6, 'Virtual', [
          b(1, 14.0, 16.0),
          b(3, 14.0, 16.0),
        ]),
        makeSection('CS301-D', 'Sec. D', 'Mg. Diego Chávez', 3.7, 'Presencial', [
          b(0, 19.0, 21.0),
          b(2, 19.0, 21.0),
        ]),
      ],
    },
    {
      id: 'IS204',
      code: 'IS204',
      name: 'Bases de Datos II',
      color: 'emerald',
      active: true,
      sections: [
        makeSection('IS204-A', 'Sec. A', 'Dra. Sofía Mendoza', 4.8, 'Presencial', [
          b(0, 11.0, 13.0),
          b(2, 11.0, 13.0),
        ]),
        makeSection('IS204-B', 'Sec. B', 'Ing. Carlos Paredes', 4.1, 'Presencial', [
          b(0, 9.0, 11.0), // Cruza con CS301-A
          b(2, 9.0, 11.0),
        ]),
        makeSection('IS204-C', 'Sec. C', 'Mg. Lucía Fernández', 4.5, 'Virtual', [
          b(1, 10.0, 12.0),
          b(3, 10.0, 12.0),
        ]),
        makeSection('IS204-D', 'Sec. D', 'Ing. Héctor Quispe', 3.5, 'Presencial', [
          b(4, 15.0, 19.0),
        ]),
      ],
    },
    {
      id: 'CS305',
      code: 'CS305',
      name: 'Sistemas Operativos',
      color: 'amber',
      active: true,
      sections: [
        makeSection('CS305-A', 'Sec. A', 'Dr. Ernesto Castillo', 4.7, 'Presencial', [
          b(1, 10.0, 12.0), // Cruza con IS204-C
          b(3, 10.0, 12.0),
        ]),
        makeSection('CS305-B', 'Sec. B', 'Ing. Valeria Rojas', 4.4, 'Presencial', [
          b(0, 14.0, 16.0),
          b(2, 14.0, 16.0),
        ]),
        makeSection('CS305-C', 'Sec. C', 'Dr. Martín Navarro', 3.9, 'Virtual', [
          b(1, 18.0, 20.0),
          b(3, 18.0, 20.0),
        ]),
        makeSection('CS305-D', 'Sec. D', 'Mg. Jorge Huamán', 4.2, 'Presencial', [
          b(4, 9.0, 13.0),
        ]),
      ],
    },
    {
      id: 'IA401',
      code: 'IA401',
      name: 'Inteligencia Artificial',
      color: 'rose',
      active: true,
      sections: [
        makeSection('IA401-A', 'Sec. A', 'Dra. Camila Torres', 5.0, 'Presencial', [
          b(1, 12.0, 14.0),
          b(3, 12.0, 14.0),
        ]),
        makeSection('IA401-B', 'Sec. B', 'Dr. Andrés Silva', 4.6, 'Virtual', [
          b(0, 16.0, 18.0),
          b(2, 16.0, 18.0),
        ]),
        makeSection('IA401-C', 'Sec. C', 'Mg. Claudia Núñez', 4.1, 'Presencial', [
          b(0, 11.0, 13.0), // Cruza con IS204-A
          b(2, 11.0, 13.0),
        ]),
        makeSection('IA401-D', 'Sec. D', 'Ing. Sergio Campos', 3.8, 'Virtual', [
          b(5, 9.0, 13.0),
        ]),
      ],
    },
    {
      id: 'MAT208',
      code: 'MAT208',
      name: 'Estadística Aplicada',
      color: 'cyan',
      active: true,
      sections: [
        makeSection('MAT208-A', 'Sec. A', 'Dra. Gabriela León', 4.5, 'Presencial', [
          b(1, 8.0, 10.0),
          b(3, 8.0, 10.0),
        ]),
        makeSection('MAT208-B', 'Sec. B', 'Mg. Fernando Ríos', 4.2, 'Virtual', [
          b(1, 14.0, 16.0), // Cruza con CS301-C
          b(3, 14.0, 16.0),
        ]),
        makeSection('MAT208-C', 'Sec. C', 'Prof. Óscar Medina', 3.6, 'Presencial', [
          b(0, 7.0, 9.0), // Cruza con CS301-B
          b(2, 7.0, 9.0),
        ]),
        makeSection('MAT208-D', 'Sec. D', 'Dra. Natalia Cruz', 4.8, 'Virtual', [
          b(0, 16.0, 18.0), // Cruza con IA401-B
          b(2, 16.0, 18.0),
        ]),
        makeSection('MAT208-E', 'Sec. E', 'Mg. Pablo Herrera', 4.0, 'Presencial', [
          b(4, 10.0, 12.0),
          b(5, 10.0, 12.0),
        ]),
      ],
    },
    {
      id: 'ING310',
      code: 'ING310',
      name: 'Arquitectura de Software',
      color: 'violet',
      active: true,
      sections: [
        makeSection('ING310-A', 'Sec. A', 'Ing. Mariana Delgado', 4.9, 'Virtual', [
          b(1, 16.0, 18.0),
          b(3, 16.0, 18.0),
        ]),
        makeSection('ING310-B', 'Sec. B', 'Dr. Ricardo Vargas', 4.4, 'Presencial', [
          b(0, 14.0, 16.0), // Cruza con CS305-B
          b(2, 14.0, 16.0),
        ]),
        makeSection('ING310-C', 'Sec. C', 'Mg. Esteban Ortiz', 3.9, 'Presencial', [
          b(2, 18.0, 21.0),
          b(4, 18.0, 20.0),
        ]),
        makeSection('ING310-D', 'Sec. D', 'Ing. Daniela Ponce', 4.6, 'Virtual', [
          b(1, 19.0, 21.0),
          b(3, 19.0, 21.0),
        ]),
      ],
    },
  ];
}
