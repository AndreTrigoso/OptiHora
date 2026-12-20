#!/usr/bin/env node
/**
 * Extractor de profesores de la Universidad de Lima desde MisProfesores.
 * Sin dependencias externas (usa fetch nativo de Node 20+/24).
 * Genera: frontend/public/data/ulima_profs.json
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'frontend', 'public', 'data', 'ulima_profs.json');

const SOURCE_URLS = [
  'https://peru.misprofesores.com/escuelas/Universidad-de-Lima_1127',
  'https://www.misprofesores.com/escuelas/Universidad-de-Lima_1127',
];

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function fixUrlSlug(str) {
  return String(str ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ñÑ]/g, (m) => (m === 'ñ' ? 'n' : 'N'))
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildProfileUrl(baseUrl, nombre, apellido, id) {
  const nSlug = fixUrlSlug(nombre);
  const aSlug = fixUrlSlug(apellido);
  const fullSlug = [nSlug, aSlug].filter(Boolean).join('-') || 'profesor';
  return `${baseUrl}/profesores/${fullSlug}_${id}`;
}

function cleanWhitespace(str) {
  return String(str ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function convertRating10To5(rating10, reviews) {
  if (!reviews || reviews <= 0 || !Number.isFinite(rating10)) {
    return 3.0;
  }
  const scaled = Math.max(1.0, Math.min(5.0, rating10 / 2.0));
  return Math.round(scaled * 10) / 10;
}

function extractDataSet(html) {
  const match = html.match(/(?:var\s+)?dataSet\s*=\s*(\[[\s\S]*?\])\s*;/);
  if (!match) {
    return null;
  }
  return JSON.parse(match[1]);
}

async function fetchSchoolHtml() {
  let lastError = null;

  for (const url of SOURCE_URLS) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8',
        },
        redirect: 'follow',
      });

      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status} al consultar ${url}`);
        continue;
      }

      const html = await response.text();
      const rawDataSet = extractDataSet(html);
      if (Array.isArray(rawDataSet) && rawDataSet.length > 0) {
        const parsedOrigin = new URL(response.url).origin;
        return { rawDataSet, sourceUrl: response.url, origin: parsedOrigin };
      }

      lastError = new Error(`No se encontró dataSet en ${response.url}`);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError ?? new Error('No se pudo obtener el catálogo de MisProfesores.');
}

async function main() {
  console.log('Descargando catálogo de profesores de la Universidad de Lima...');
  const { rawDataSet, sourceUrl, origin } = await fetchSchoolHtml();

  const seenIds = new Set();
  const professors = [];

  for (const item of rawDataSet) {
    const id = String(item?.i ?? '').trim();
    if (!id || seenIds.has(id)) continue;

    const first = cleanWhitespace(item?.n);
    const last = cleanWhitespace(item?.a);
    const displayLast = last === '-' || last === '.' ? '' : last;
    const name = cleanWhitespace([first, displayLast].filter(Boolean).join(' '));
    if (!name) continue;

    const reviews = Math.max(0, Number.parseInt(String(item?.m ?? '0'), 10) || 0);
    const rawRating =
      item?.c !== null && item?.c !== undefined && String(item.c).trim() !== ''
        ? Number.parseFloat(String(item.c))
        : Number.NaN;
    const rating_10 =
      reviews > 0 && Number.isFinite(rawRating)
        ? Math.round(rawRating * 100) / 100
        : null;
    const rating_5 = convertRating10To5(rawRating, reviews);

    seenIds.add(id);
    professors.push({
      id,
      name,
      rating_10,
      rating_5,
      reviews,
      url: buildProfileUrl(origin, first, last, id),
    });
  }

  // Orden determinístico: nombre alfabético (es) y desempate por id
  professors.sort((a, b) => {
    const cmp = a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    return Number(a.id) - Number(b.id);
  });

  // Evitar commits vacíos si la lista de profesores no cambió respecto al archivo actual
  try {
    const existingRaw = await readFile(OUTPUT_PATH, 'utf8');
    const existing = JSON.parse(existingRaw);
    if (JSON.stringify(existing?.professors ?? null) === JSON.stringify(professors)) {
      console.log(`Sin cambios en los ${professors.length} profesores; se conserva ${OUTPUT_PATH}.`);
      return;
    }
  } catch {
    // Archivo aún no existe o no es JSON válido; continuar con escritura
  }

  const payload = {
    school: 'Universidad de Lima',
    source: sourceUrl,
    updated_at: new Date().toISOString(),
    count: professors.length,
    professors,
  };

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  console.log(`OK: ${professors.length} profesores guardados en ${OUTPUT_PATH}`);
  console.log(`Fuente: ${sourceUrl}`);
}

main().catch((err) => {
  console.error('Error ejecutando fetch_ulima_profs.mjs:', err);
  process.exit(1);
});
