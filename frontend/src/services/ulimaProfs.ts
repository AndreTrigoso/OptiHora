import { useCallback, useEffect, useState } from 'react';

export interface UlimaProfessor {
  id: string;
  name: string;
  rating_10: number | null;
  rating_5: number;
  reviews: number;
  url: string;
}

interface UlimaCatalogJson {
  updated_at: string;
  professors: UlimaProfessor[];
}

interface IndexedProfessor {
  prof: UlimaProfessor;
  normalized: string;
  tokens: string[];
  sortedTokensKey: string;
}

interface CatalogCache {
  updatedAt: string | null;
  indexed: IndexedProfessor[];
  exactByNormalized: Map<string, UlimaProfessor>;
  exactByTokenSet: Map<string, UlimaProfessor>;
}

let catalogCache: CatalogCache | null = null;
let loadPromise: Promise<CatalogCache> | null = null;

export function normalizeProfText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCatalogCache(data: UlimaCatalogJson): CatalogCache {
  const indexed: IndexedProfessor[] = [];
  const exactByNormalized = new Map<string, UlimaProfessor>();
  const exactByTokenSet = new Map<string, UlimaProfessor>();

  for (const prof of data.professors ?? []) {
    const normalized = normalizeProfText(prof.name);
    if (!normalized) continue;
    const tokens = normalized.split(' ').filter(Boolean);
    const sortedTokensKey = [...tokens].sort().join(' ');

    indexed.push({ prof, normalized, tokens, sortedTokensKey });

    const prevNorm = exactByNormalized.get(normalized);
    if (!prevNorm || prof.reviews > prevNorm.reviews) {
      exactByNormalized.set(normalized, prof);
    }

    const prevSet = exactByTokenSet.get(sortedTokensKey);
    if (!prevSet || prof.reviews > prevSet.reviews) {
      exactByTokenSet.set(sortedTokensKey, prof);
    }
  }

  return {
    updatedAt: data.updated_at ?? null,
    indexed,
    exactByNormalized,
    exactByTokenSet,
  };
}

export async function loadUlimaProfs(): Promise<CatalogCache> {
  if (catalogCache) return catalogCache;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch('/data/ulima_profs.json', { cache: 'force-cache' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as UlimaCatalogJson;
      catalogCache = buildCatalogCache(data);
      return catalogCache;
    } catch {
      catalogCache = {
        updatedAt: null,
        indexed: [],
        exactByNormalized: new Map(),
        exactByTokenSet: new Map(),
      };
      return catalogCache;
    }
  })();

  return loadPromise;
}

export function searchProfessorsInCache(
  cache: CatalogCache | null,
  query: string,
  limit = 8
): UlimaProfessor[] {
  if (!cache || cache.indexed.length === 0) return [];
  const normQuery = normalizeProfText(query);
  if (normQuery.length < 2) return [];

  const queryTokens = normQuery.split(' ').filter(Boolean);
  if (queryTokens.length === 0) return [];

  const scored: Array<{ prof: UlimaProfessor; score: number }> = [];

  for (let i = 0; i < cache.indexed.length; i++) {
    const entry = cache.indexed[i];

    // Cada token buscado debe coincidir con algún token o subcadena del nombre (sin importar el orden)
    let allMatched = true;
    let prefixHits = 0;
    let exactTokenHits = 0;

    for (let t = 0; t < queryTokens.length; t++) {
      const qt = queryTokens[t];
      let matchedToken = false;
      let isPrefix = false;
      let isExact = false;

      for (let w = 0; w < entry.tokens.length; w++) {
        const wt = entry.tokens[w];
        if (wt === qt) {
          matchedToken = true;
          isPrefix = true;
          isExact = true;
          break;
        }
        if (wt.startsWith(qt)) {
          matchedToken = true;
          isPrefix = true;
        } else if (wt.includes(qt)) {
          matchedToken = true;
        }
      }

      if (!matchedToken) {
        allMatched = false;
        break;
      }
      if (isPrefix) prefixHits++;
      if (isExact) exactTokenHits++;
    }

    if (!allMatched) continue;

    // Puntuación de relevancia: coincidencia exacta > prefijos > cantidad de evaluaciones
    let score = 0;
    if (entry.normalized === normQuery) score += 1000;
    if (entry.normalized.startsWith(normQuery)) score += 300;
    score += exactTokenHits * 120 + prefixHits * 50;
    score += Math.min(entry.prof.reviews, 300) * 0.4;

    scored.push({ prof: entry.prof, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.prof.reviews - a.prof.reviews;
  });

  return scored.slice(0, limit).map((s) => s.prof);
}

export function findProfessorInCache(
  cache: CatalogCache | null,
  professorName: string
): UlimaProfessor | null {
  if (!cache || !professorName) return null;
  const norm = normalizeProfText(professorName);
  if (!norm) return null;

  const direct = cache.exactByNormalized.get(norm);
  if (direct) return direct;

  // Quitar prefijos académicos comunes (Dr., Dra., Ing., Mg., Prof.) para emparejar mejor
  const withoutTitle = norm.replace(/^(dr|dra|ing|mg|prof|lic|econ|arq)\s+/, '').trim();
  if (withoutTitle && withoutTitle !== norm) {
    const cleanHit = cache.exactByNormalized.get(withoutTitle);
    if (cleanHit) return cleanHit;
    const cleanKey = withoutTitle.split(' ').filter(Boolean).sort().join(' ');
    const setHit = cache.exactByTokenSet.get(cleanKey);
    if (setHit) return setHit;
  }

  const sortedKey = norm.split(' ').filter(Boolean).sort().join(' ');
  const exactSet = cache.exactByTokenSet.get(sortedKey);
  if (exactSet) return exactSet;

  // Coincidencia flexible por subconjunto de tokens (ej. "Chon Torres Octavio" <-> "Octavio Chon")
  const cleanTokens = (withoutTitle || norm).split(' ').filter((t) => t.length >= 2);
  if (cleanTokens.length < 2) return null;
  const querySet = new Set(cleanTokens);

  let bestMatch: UlimaProfessor | null = null;
  let bestScore = -1;

  for (let i = 0; i < cache.indexed.length; i++) {
    const entry = cache.indexed[i];
    const entryTokens = entry.tokens.filter((t) => t.length >= 2);
    if (entryTokens.length < 2) continue;

    let overlap = 0;
    for (const t of entryTokens) {
      if (querySet.has(t)) overlap++;
    }

    // Todos los tokens de uno deben estar contenidos en el otro (con al menos 2 tokens coincidentes)
    const minLen = Math.min(entryTokens.length, cleanTokens.length);
    if (overlap >= 2 && overlap === minLen) {
      const score = overlap * 1000 + Math.min(entry.prof.reviews, 500);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = entry.prof;
      }
    }
  }

  return bestMatch;
}

export function useUlimaProfs() {
  const [cache, setCache] = useState<CatalogCache | null>(catalogCache);

  useEffect(() => {
    let mounted = true;
    if (!catalogCache) {
      void loadUlimaProfs().then((loaded) => {
        if (mounted) setCache(loaded);
      });
    }
    return () => {
      mounted = false;
    };
  }, []);

  const search = useCallback(
    (query: string, limit = 8) => searchProfessorsInCache(cache, query, limit),
    [cache]
  );

  const findMatch = useCallback(
    (name: string) => findProfessorInCache(cache, name),
    [cache]
  );

  return {
    isLoaded: Boolean(cache),
    count: cache?.indexed.length ?? 0,
    updatedAt: cache?.updatedAt ?? null,
    search,
    findMatch,
  };
}
