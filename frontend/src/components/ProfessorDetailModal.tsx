import React, { useEffect, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  Laptop,
  MapPin,
  MessageSquare,
  Star,
  User,
  X,
} from 'lucide-react';
import { getCoursePalette } from '../data/scheduleDefaults';
import { useUlimaProfs } from '../services/ulimaProfs';
import type { Course, Section } from '../types/schedule';
import { formatBlockLabel } from '../utils/bitmask';

export interface ProfCommentItem {
  date: string;
  course?: string;
  rating?: string;
  text: string;
}

interface CommentsApiResponse {
  comments: ProfCommentItem[];
  blocked?: boolean;
}

// Caché en memoria en el cliente para no repetir llamadas al mismo profesor
const commentsClientCache = new Map<string, CommentsApiResponse>();

interface ProfessorDetailModalProps {
  course: Course;
  section: Section;
  onClose: () => void;
}

export const ProfessorDetailModal: React.FC<ProfessorDetailModalProps> = ({
  course,
  section,
  onClose,
}) => {
  const { findMatch } = useUlimaProfs();
  const profMatch = findMatch(section.professor);
  const palette = getCoursePalette(course.color);

  const profileUrl = profMatch?.url ?? null;
  const fallbackSearchUrl = `https://peru.misprofesores.com/Buscar?q=${encodeURIComponent(
    section.professor
  )}`;

  const [loading, setLoading] = useState<boolean>(
    Boolean(profileUrl) && !commentsClientCache.has(profileUrl ?? '')
  );
  const [data, setData] = useState<CommentsApiResponse | null>(() =>
    profileUrl ? (commentsClientCache.get(profileUrl) ?? null) : null
  );

  // Cerrar con Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Consultar /api/prof-comments on-demand con caché en memoria
  useEffect(() => {
    if (!profileUrl) {
      setLoading(false);
      setData({ comments: [] });
      return;
    }

    const cached = commentsClientCache.get(profileUrl);
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const res = await fetch(
          `/api/prof-comments?url=${encodeURIComponent(profileUrl)}`
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as CommentsApiResponse;
        const normalized: CommentsApiResponse = {
          comments: Array.isArray(json.comments) ? json.comments : [],
          blocked: Boolean(json.blocked),
        };
        commentsClientCache.set(profileUrl, normalized);
        if (!cancelled) {
          setData(normalized);
        }
      } catch {
        const fallback: CommentsApiResponse = { comments: [], blocked: true };
        commentsClientCache.set(profileUrl, fallback);
        if (!cancelled) {
          setData(fallback);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [profileUrl]);

  const displayRating = profMatch ? profMatch.rating_5 : section.professor_rating;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
      >
        {/* Course Header */}
        <div
          className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4"
          style={{ borderTopWidth: '4px', borderTopColor: palette.accent }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${palette.bg} ${palette.border} ${palette.text}`}
              >
                {course.code}
              </span>
              <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-[#111827]">
                {section.code}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                  section.modality === 'Virtual'
                    ? 'bg-sky-50 text-sky-700'
                    : 'bg-gray-100 text-[#4B5563]'
                }`}
              >
                {section.modality === 'Virtual' ? (
                  <Laptop className="h-3 w-3" />
                ) : (
                  <MapPin className="h-3 w-3 text-[#F26522]" />
                )}
                {section.classroom ? `Aula ${section.classroom}` : section.modality}
              </span>
            </div>

            <h2 className="mt-1.5 text-base font-extrabold text-[#111827]">
              {course.name}
            </h2>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B5563]">
              <Calendar className="h-3.5 w-3.5 text-[#F26522]" />
              {section.blocks.map((blk, i) => (
                <span
                  key={i}
                  className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-gray-700"
                >
                  {formatBlockLabel(blk)}
                </span>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            title="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Professor Card + Rating + MisProfesores CTA */}
          <div className="rounded-xl border border-[#FFD6BF] bg-[#FFF4ED]/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#F26522] ring-1 ring-[#FFD6BF]">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#9A3412]">
                    Docente
                  </p>
                  <p className="text-sm font-extrabold text-[#111827]">
                    {section.professor}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-[#FFD6BF] bg-white px-3 py-1.5">
                <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                <div className="text-right">
                  <p className="font-mono text-sm font-extrabold text-[#111827]">
                    {displayRating.toFixed(1)}
                    <span className="text-xs font-normal text-[#4B5563]"> / 5</span>
                  </p>
                  <p className="text-[10px] text-[#4B5563]">
                    {profMatch
                      ? `${profMatch.reviews} ${profMatch.reviews === 1 ? 'evaluación' : 'evaluaciones'}`
                      : 'Puntaje manual'}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-3.5">
              <a
                href={profileUrl ?? fallbackSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#F26522] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#D95314]"
              >
                {profileUrl
                  ? 'Ver perfil completo en MisProfesores'
                  : 'Buscar profesor en MisProfesores'}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Recent Comments Section */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4B5563]">
                <MessageSquare className="h-3.5 w-3.5 text-[#F26522]" />
                Comentarios recientes
              </h3>
              {profMatch && !loading && data && data.comments.length > 0 && (
                <span className="text-[10px] font-medium text-gray-400">
                  Últimos {data.comments.length} de MisProfesores
                </span>
              )}
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="animate-pulse rounded-xl border border-gray-200 bg-[#F9FAFB] p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-3 w-28 rounded bg-gray-200" />
                      <div className="h-3 w-16 rounded bg-gray-200" />
                    </div>
                    <div className="mt-2.5 h-3 w-full rounded bg-gray-200" />
                    <div className="mt-1.5 h-3 w-4/5 rounded bg-gray-200" />
                  </div>
                ))}
              </div>
            ) : data && data.comments.length > 0 ? (
              <div className="space-y-2.5">
                {data.comments.map((c, idx) => (
                  <article
                    key={idx}
                    className="rounded-xl border border-gray-200 bg-[#F9FAFB] p-3.5"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.course && (
                          <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-[#111827] ring-1 ring-gray-200">
                            {c.course}
                          </span>
                        )}
                        {c.rating && (
                          <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                            ★ {c.rating}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-gray-500">
                        {c.date}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#111827]">
                      {c.text}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 bg-[#F9FAFB] px-4 py-5 text-center">
                <p className="text-xs font-semibold text-[#111827]">
                  {!profileUrl
                    ? 'Este docente no figura en el catálogo local de MisProfesores.'
                    : data?.blocked
                      ? 'No pudimos cargar los comentarios automáticamente en este momento.'
                      : 'Aún no hay comentarios públicos visibles para mostrar aquí.'}
                </p>
                <p className="mt-1 text-[11px] text-[#4B5563]">
                  Puedes revisar todas sus reseñas directamente desde el botón superior de MisProfesores.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
