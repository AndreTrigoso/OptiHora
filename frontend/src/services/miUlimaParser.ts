import { COURSE_PALETTES } from '../data/scheduleDefaults';
import type { Course, Modality, Section, TimeBlock } from '../types/schedule';
import { blocksToMask, hourToSlot, NUM_DAYS } from '../utils/bitmask';
import { findProfessorInCache, loadUlimaProfs } from './ulimaProfs';

export interface MiUlimaCycleMeta {
  year: string | null;
  term: string | null;
  cycleLabel: string | null;
  specialty: string | null;
}

export interface MiUlimaImportStats {
  totalCoursesInHtml: number;
  coursesWithSections: number;
  totalSections: number;
  matchedSections: number;
  uniqueMatchedProfessors: number;
}

export interface MiUlimaParseResult {
  courses: Course[];
  meta: MiUlimaCycleMeta;
  stats: MiUlimaImportStats;
}

const LOWERCASE_WORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'y',
  'e',
  'en',
  'a',
  'al',
  'para',
  'por',
  'con',
  'sin',
  'o',
  'u',
]);

const ROMAN_NUMERALS = new Set(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']);

function toTitleCase(raw: string, preserveRoman = false): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word, idx) => {
      const upper = word.toUpperCase();
      if (preserveRoman && ROMAN_NUMERALS.has(upper)) return upper;
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function formatProfessorName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Por asignar';

  // Si viene como "APELLIDOS, NOMBRES" -> convertir a "Nombres Apellidos"
  if (cleaned.includes(',')) {
    const [lastPart, ...rest] = cleaned.split(',');
    const firstPart = rest.join(' ').trim();
    const combined = [firstPart, lastPart.trim()].filter(Boolean).join(' ');
    return toTitleCase(combined, false);
  }
  return toTitleCase(cleaned, false);
}

function decodeHtmlBuffer(buffer: ArrayBuffer): string {
  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  const declaresWin1252 =
    /charset\s*=\s*["']?\s*(windows-1252|iso-8859-1|latin1)/i.test(utf8Text.slice(0, 4096));

  if (utf8Text.includes('\uFFFD') || declaresWin1252) {
    try {
      return new TextDecoder('windows-1252').decode(buffer);
    } catch {
      return utf8Text;
    }
  }
  return utf8Text;
}

function unescapeJsString(raw: string): string {
  return raw
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
    .replace(/\\n/g, ' ')
    .replace(/\\r/g, '')
    .replace(/\\t/g, ' ')
    .trim();
}

/**
 * Extrae el cuerpo `{ ... }` balanceado que comienza en `openBraceIdx`,
 * ignorando llaves dentro de literales de cadena JS ('...' o "...").
 */
function extractBalancedBlock(src: string, openBraceIdx: number): { body: string; endIdx: number } | null {
  if (src[openBraceIdx] !== '{') return null;
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = openBraceIdx; i < src.length; i++) {
    const ch = src[i];
    if (inSingle) {
      if (ch === '\\') {
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return {
          body: src.slice(openBraceIdx + 1, i),
          endIdx: i,
        };
      }
    }
  }
  return null;
}

/**
 * Encuentra todos los bloques `with(<targetPattern>[...]){ ... }` de forma segura (sin eval).
 */
function findWithBlocks(src: string, varName: string): string[] {
  const blocks: string[] = [];
  const regex = new RegExp(`with\\s*\\(\\s*${varName}\\s*\\[[^\\]]+\\]\\s*\\)\\s*\\{`, 'g');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(src)) !== null) {
    const openBraceIdx = match.index + match[0].length - 1;
    const extracted = extractBalancedBlock(src, openBraceIdx);
    if (extracted) {
      blocks.push(extracted.body);
      regex.lastIndex = extracted.endIdx + 1;
    }
  }
  return blocks;
}

function extractStringProp(block: string, prop: string): string {
  const re = new RegExp(
    `(?:^|[;\\n\\r\\s])${prop}\\s*=\\s*(?:"((?:\\\\.|[^"\\\\])*)"|'((?:\\\\.|[^'\\\\])*)')`,
    'm'
  );
  const m = block.match(re);
  if (!m) return '';
  return unescapeJsString(m[1] ?? m[2] ?? '');
}

function extractNumberProp(block: string, prop: string): number | undefined {
  const re = new RegExp(`(?:^|[;\\n\\r\\s])${prop}\\s*=\\s*["']?(-?\\d+(?:\\.\\d+)?)["']?`, 'm');
  const m = block.match(re);
  if (!m) return undefined;
  const n = Number.parseFloat(m[1]);
  return Number.isFinite(n) ? n : undefined;
}

function parseHoursByDay(sectionBody: string): number[][] {
  const byDay: number[][] = Array.from({ length: NUM_DAYS }, () => []);

  // Patrón 1: nHorario[d] = [19.0, 20.0, 21.0] o nHorario[d] = new Array(19, 20, 21)
  const arrAssignRe =
    /nHorario\s*\[\s*([0-5])\s*\]\s*=\s*(?:\[([^\]]*)\]|new\s+Array\s*\(([^)]*)\))/g;
  let m: RegExpExecArray | null;
  while ((m = arrAssignRe.exec(sectionBody)) !== null) {
    const day = Number.parseInt(m[1], 10);
    const listStr = m[2] ?? m[3] ?? '';
    const nums = listStr.match(/\d+(?:\.\d+)?/g);
    if (nums) {
      for (const s of nums) {
        const val = Number.parseFloat(s);
        if (Number.isFinite(val) && val >= 7 && val < 22) {
          byDay[day].push(val);
        }
      }
    }
  }

  // Patrón 2: nHorario[d][k] = 19.0
  const elemAssignRe =
    /nHorario\s*\[\s*([0-5])\s*\]\s*\[\s*\d+\s*\]\s*=\s*["']?(\d+(?:\.\d+)?)["']?/g;
  while ((m = elemAssignRe.exec(sectionBody)) !== null) {
    const day = Number.parseInt(m[1], 10);
    const val = Number.parseFloat(m[2]);
    if (Number.isFinite(val) && val >= 7 && val < 22) {
      byDay[day].push(val);
    }
  }

  // Patrón 3: nHorario[d].push(19.0)
  const pushRe = /nHorario\s*\[\s*([0-5])\s*\]\s*\.push\s*\(([^)]+)\)/g;
  while ((m = pushRe.exec(sectionBody)) !== null) {
    const day = Number.parseInt(m[1], 10);
    const nums = m[2].match(/\d+(?:\.\d+)?/g);
    if (nums) {
      for (const s of nums) {
        const val = Number.parseFloat(s);
        if (Number.isFinite(val) && val >= 7 && val < 22) {
          byDay[day].push(val);
        }
      }
    }
  }

  return byDay;
}

function hoursByDayToBlocks(byDay: number[][]): TimeBlock[] {
  const blocks: TimeBlock[] = [];

  for (let d = 0; d < NUM_DAYS; d++) {
    const uniqueHours = [...new Set(byDay[d])].sort((a, b) => a - b);
    if (uniqueHours.length === 0) continue;

    // Cada número h representa la hora [h, h + 1]; fusionar intervalos consecutivos/solapados
    let curStart = uniqueHours[0];
    let curEnd = uniqueHours[0] + 1;

    for (let i = 1; i < uniqueHours.length; i++) {
      const h = uniqueHours[i];
      if (h <= curEnd + 0.01) {
        curEnd = Math.max(curEnd, h + 1);
      } else {
        const startSlot = hourToSlot(curStart);
        const endSlot = hourToSlot(curEnd);
        if (endSlot > startSlot) {
          blocks.push({ day: d, startSlot, endSlot });
        }
        curStart = h;
        curEnd = h + 1;
      }
    }

    const startSlot = hourToSlot(curStart);
    const endSlot = hourToSlot(curEnd);
    if (endSlot > startSlot) {
      blocks.push({ day: d, startSlot, endSlot });
    }
  }

  return blocks;
}

function parseClassrooms(sectionBody: string): { classroom?: string; modality: Modality } {
  const rooms = new Set<string>();

  // sAula[d] = "..." o sAula[d][k] = "..."
  const roomRe =
    /sAula\s*\[\s*[0-5]\s*\](?:\s*\[\s*\d+\s*\])?\s*=\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')/g;
  let m: RegExpExecArray | null;
  while ((m = roomRe.exec(sectionBody)) !== null) {
    const val = unescapeJsString(m[1] ?? m[2] ?? '').trim();
    if (val && val !== '-' && val.toLowerCase() !== 'null') {
      rooms.add(val);
    }
  }

  // sAula[d] = ["...","..."] o new Array("...")
  const roomArrRe =
    /sAula\s*\[\s*[0-5]\s*\]\s*=\s*(?:\[([^\]]*)\]|new\s+Array\s*\(([^)]*)\))/g;
  while ((m = roomArrRe.exec(sectionBody)) !== null) {
    const listStr = m[1] ?? m[2] ?? '';
    const strRe = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
    let sm: RegExpExecArray | null;
    while ((sm = strRe.exec(listStr)) !== null) {
      const val = unescapeJsString(sm[1] ?? sm[2] ?? '').trim();
      if (val && val !== '-' && val.toLowerCase() !== 'null') {
        rooms.add(val);
      }
    }
  }

  const roomList = [...rooms];
  const isVirtual = roomList.some((r) => /vir|rem/i.test(r));

  return {
    classroom: roomList.length > 0 ? roomList.slice(0, 2).join(' / ') : undefined,
    modality: isVirtual ? 'Virtual' : 'Presencial',
  };
}

/**
 * Divide el HTML en bloques completos por cada curso usando
 * `cursosDisp[i] = new CursosHabPreObj()` hasta el siguiente `cursosDisp[` o `var cDlength=`.
 */
function splitCourseChunks(src: string): string[] {
  const startRe = /cursosDisp\s*\[\s*\d+\s*\]\s*=\s*new\s+CursosHabPreObj\s*\(\s*\)/g;
  const starts: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = startRe.exec(src)) !== null) {
    starts.push(m.index);
  }
  if (starts.length === 0) return [];

  const endMarkerMatch = src.slice(starts[starts.length - 1]).match(/var\s+cDlength\s*=/);
  const lastEnd = endMarkerMatch && endMarkerMatch.index !== undefined
    ? starts[starts.length - 1] + endMarkerMatch.index
    : src.length;

  const chunks: string[] = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1] : lastEnd;
    chunks.push(src.slice(start, end));
  }
  return chunks;
}

/**
 * Elimina únicamente los bloques balanceados `with(oSeccion[...]){ ... }`
 * conservando tanto las propiedades anteriores como posteriores a las secciones.
 */
function stripSectionWithBlocks(src: string): string {
  const regex = /with\s*\(\s*oSeccion\s*\[[^\]]+\]\s*\)\s*\{/g;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(src)) !== null) {
    const openBraceIdx = match.index + match[0].length - 1;
    const extracted = extractBalancedBlock(src, openBraceIdx);
    if (extracted) {
      result += src.slice(lastIndex, match.index);
      lastIndex = extracted.endIdx + 1;
      regex.lastIndex = lastIndex;
    }
  }
  result += src.slice(lastIndex);
  return result;
}

export async function parseMiUlimaHtmlFile(file: File): Promise<MiUlimaParseResult> {
  const buffer = await file.arrayBuffer();
  const html = decodeHtmlBuffer(buffer);
  return parseMiUlimaHtmlString(html);
}

export async function parseMiUlimaHtmlString(html: string): Promise<MiUlimaParseResult> {
  const profsCache = await loadUlimaProfs();

  // Metadata opcional del ciclo
  const yearMatch = html.match(/nAaCiclo\s*=\s*["']?(\d{4})["']?/);
  const termMatch = html.match(/nNuCiclo\s*=\s*["']?(\d{1,2})["']?/);
  const specMatch = html.match(
    /sNoCmpEspc\s*=\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')/
  );

  const year = yearMatch?.[1] ?? null;
  const term = termMatch?.[1] ?? null;
  const cycleLabel = year && term !== null ? `${year}-${term}` : year ?? null;
  const specialty = specMatch
    ? toTitleCase(unescapeJsString(specMatch[1] ?? specMatch[2] ?? ''), true)
    : null;

  const courseChunks = splitCourseChunks(html);
  const courseBlocks =
    courseChunks.length > 0 ? courseChunks : findWithBlocks(html, 'cursosDisp');
  if (courseBlocks.length === 0) {
    throw new Error(
      'No se encontraron cursos de Mi ULima (cursosDisp) en este archivo HTML. Verifica que guardaste la página del Generador de Horarios.'
    );
  }

  const courses: Course[] = [];
  let totalSections = 0;
  let matchedSections = 0;
  const uniqueMatchedProfIds = new Set<string>();

  for (let i = 0; i < courseBlocks.length; i++) {
    const courseBody = courseBlocks[i];
    const sectionBlocks = findWithBlocks(courseBody, 'oSeccion');
    if (sectionBlocks.length === 0) continue;

    // Quitar solo los bloques internos de oSeccion[j], conservando sCoCurs/sNoCmpCurs al final
    const courseOwnProps = stripSectionWithBlocks(courseBody);

    const code = extractStringProp(courseOwnProps, 'sCoCurs') || `CUR${i + 1}`;
    const rawName = extractStringProp(courseOwnProps, 'sNoCmpCurs') || `Curso ${code}`;
    const credits = extractNumberProp(courseOwnProps, 'nNuCr');
    const level = extractNumberProp(courseOwnProps, 'nNuNiv');
    const category = extractStringProp(courseOwnProps, 'sCoCrcCurs') || undefined;

    const sections: Section[] = [];

    for (let j = 0; j < sectionBlocks.length; j++) {
      const secBody = sectionBlocks[j];
      const secCodeRaw = extractStringProp(secBody, 'sCoSecc') || String(j + 1);
      const secCode = /^\d+$/.test(secCodeRaw) ? `Sec. ${secCodeRaw}` : secCodeRaw;

      const rawProf = extractStringProp(secBody, 'sNoProf');
      const formattedProf = formatProfessorName(rawProf);

      const hoursByDay = parseHoursByDay(secBody);
      const blocks = hoursByDayToBlocks(hoursByDay);
      if (blocks.length === 0) continue;

      const { classroom, modality } = parseClassrooms(secBody);

      // Cruce automático contra MisProfesores (probando formato limpio y crudo)
      const profMatch =
        findProfessorInCache(profsCache, formattedProf) ??
        findProfessorInCache(profsCache, rawProf);

      const rating = profMatch ? profMatch.rating_5 : 3.0;
      if (profMatch) {
        matchedSections++;
        uniqueMatchedProfIds.add(profMatch.id);
      }

      sections.push({
        id: `${code}-${secCodeRaw}-${j}`,
        code: secCode,
        professor: formattedProf,
        professor_rating: rating,
        modality,
        classroom,
        blocks,
        mask: blocksToMask(blocks),
      });
    }

    if (sections.length === 0) continue;
    totalSections += sections.length;

    const palette = COURSE_PALETTES[courses.length % COURSE_PALETTES.length];
    courses.push({
      id: `${code}-${courses.length + 1}`,
      code,
      name: toTitleCase(rawName, true),
      color: palette.key,
      active: false, // Desactivados por defecto para que el alumno elija sus 4–6 cursos
      credits,
      level,
      category,
      sections,
    });
  }

  if (courses.length === 0) {
    throw new Error(
      'Se detectó la estructura de Mi ULima, pero ningún curso tenía secciones con horarios válidos.'
    );
  }

  return {
    courses,
    meta: {
      year,
      term,
      cycleLabel,
      specialty,
    },
    stats: {
      totalCoursesInHtml: courseBlocks.length,
      coursesWithSections: courses.length,
      totalSections,
      matchedSections,
      uniqueMatchedProfessors: uniqueMatchedProfIds.size,
    },
  };
}
