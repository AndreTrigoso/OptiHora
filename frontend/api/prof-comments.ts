export interface ProfComment {
  date: string;
  course?: string;
  rating?: string;
  text: string;
}

export interface ProfCommentsPayload {
  comments: ProfComment[];
  blocked?: boolean;
}

const ALLOWED_PREFIXES = [
  'https://peru.misprofesores.com/profesores/',
  'https://www.misprofesores.com/profesores/',
];

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isAllowedMisProfesoresUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!ALLOWED_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'peru.misprofesores.com' ||
        parsed.hostname === 'www.misprofesores.com') &&
      parsed.pathname.startsWith('/profesores/')
    );
  } catch {
    return false;
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  uuml: 'ü',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
  Uuml: 'Ü',
  iquest: '¿',
  iexcl: '¡',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  ndash: '–',
  mdash: '—',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    )
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => NAMED_ENTITIES[name] ?? full);
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMisProfesoresComments(html: string, maxComments = 5): ProfComment[] {
  const comments: ProfComment[] = [];
  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = rowRegex.exec(html)) !== null && comments.length < maxComments) {
    const row = match[1];
    if (!row.includes('commentsParagraph')) continue;

    const textMatch = row.match(
      /<p[^>]*class=["'][^"']*commentsParagraph[^"']*["'][^>]*>([\s\S]*?)<\/p>/i
    );
    const text = textMatch ? stripTags(textMatch[1]) : '';
    if (!text || /\[comentario esperando revisi[oó]n\]/i.test(text)) {
      continue;
    }

    const dateMatch = row.match(
      /<div[^>]*class=["'][^"']*\bdate\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    const date = dateMatch ? stripTags(dateMatch[1]) : '';

    // Primera nota <span class="score ..."> corresponde a Calidad General (escala 0-10)
    const scoreMatch = row.match(
      /<span[^>]*class=["'][^"']*\bscore\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
    );
    let rating: string | undefined;
    if (scoreMatch) {
      const rawScore = stripTags(scoreMatch[1]);
      const num = Number.parseFloat(rawScore);
      if (Number.isFinite(num)) {
        const scaled5 = Math.max(1.0, Math.min(5.0, num / 2.0));
        rating = `${scaled5.toFixed(1)} / 5`;
      } else if (rawScore) {
        rating = rawScore;
      }
    }

    const courseMatch = row.match(
      /<span[^>]*class=["'][^"']*\bname\b[^"']*["'][^>]*>[\s\S]*?<span[^>]*class=["'][^"']*\bresponse\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
    );
    const courseRaw = courseMatch ? stripTags(courseMatch[1]) : '';
    const course =
      courseRaw && courseRaw.toLowerCase() !== 'n/a' && courseRaw !== '-'
        ? courseRaw
        : undefined;

    comments.push({
      date: date || 'Reciente',
      course,
      rating,
      text,
    });
  }

  return comments;
}

export async function fetchAndParseProfComments(
  profileUrl: string
): Promise<ProfCommentsPayload> {
  if (!isAllowedMisProfesoresUrl(profileUrl)) {
    return { comments: [], blocked: true };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(profileUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return { comments: [], blocked: true };
    }

    const html = await response.text();
    if (response.url.includes('/error.php')) {
      return { comments: [], blocked: true };
    }

    const comments = parseMisProfesoresComments(html, 5);
    if (
      comments.length === 0 &&
      !html.includes('commentsParagraph') &&
      /cf-challenge|verify you are human|just a moment/i.test(html)
    ) {
      return { comments: [], blocked: true };
    }

    return { comments };
  } catch {
    return { comments: [], blocked: true };
  }
}

interface VercelReq {
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

interface VercelRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  const rawQueryUrl = req.query?.url;
  const profileUrl = Array.isArray(rawQueryUrl) ? rawQueryUrl[0] : rawQueryUrl ?? '';

  if (!isAllowedMisProfesoresUrl(profileUrl)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(400).json({ error: 'URL de MisProfesores no permitida', comments: [] });
    return;
  }

  const payload = await fetchAndParseProfComments(profileUrl);

  res.setHeader(
    'Cache-Control',
    payload.blocked ? 's-maxage=300, stale-while-revalidate' : 's-maxage=86400, stale-while-revalidate'
  );
  res.status(200).json(payload);
}
