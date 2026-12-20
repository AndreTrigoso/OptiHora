import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { ConfigPanel } from './components/ConfigPanel';
import { CourseModal } from './components/CourseModal';
import { ImportUlimaModal } from './components/ImportUlimaModal';
import type { MainTab } from './components/MainNavTabs';
import { MallaView } from './components/MallaView';
import { OnboardingScreen } from './components/OnboardingScreen';
import { PreferencesWizard } from './components/PreferencesWizard';
import { ProfessorDetailModal } from './components/ProfessorDetailModal';
import { TopBar } from './components/TopBar';
import { WeeklyGrid } from './components/WeeklyGrid';
import { DEFAULT_WEIGHTS } from './data/scheduleDefaults';
import { initEngine, optimizeSchedule } from './engine/wasmBridge';
import type { MiUlimaParseResult } from './services/miUlimaParser';
import type {
  Course,
  OptiHoraExportSchema,
  Section,
  SolverInputPayload,
  SolverResult,
  WeekMask,
  Weights,
} from './types/schedule';
import {
  blocksToMask,
  EMPTY_WEEK_MASK,
  maskToBlocks,
  toggleSlotInMask,
} from './utils/bitmask';
import { downloadICS } from './utils/icsExport';

type AppScreen = 'onboarding' | 'wizard' | 'workspace';

interface ToastState {
  message: string;
  tone: 'success' | 'info';
}

export function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('schedule');
  const [screen, setScreen] = useState<AppScreen>('onboarding');
  const [courses, setCourses] = useState<Course[]>([]);
  const [weights, setWeights] = useState<Weights>(() => ({ ...DEFAULT_WEIGHTS }));
  const [blockedMask, setBlockedMask] = useState<WeekMask>(() => EMPTY_WEEK_MASK());
  const [solverResult, setSolverResult] = useState<SolverResult | null>(null);
  const [selectedRankIndex, setSelectedRankIndex] = useState(0);
  const [isOptimizing, setIsOptimizing] = useState(false);

  const [importSummary, setImportSummary] = useState<MiUlimaParseResult | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [importUlimaOpen, setImportUlimaOpen] = useState(false);
  const [inspectedTarget, setInspectedTarget] = useState<{
    course: Course;
    section: Section;
  } | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Pre-inicializar el motor al abrir la aplicación
  useEffect(() => {
    void initEngine();
  }, []);

  const runOptimization = useCallback(
    async (
      nextCourses: Course[],
      nextBlocked: WeekMask,
      nextWeights: Weights
    ) => {
      setIsOptimizing(true);
      try {
        const payload: SolverInputPayload = {
          courses: nextCourses.map((c) => ({
            id: c.id,
            name: c.name,
            active: c.active,
            sections: c.sections.map((s) => ({
              id: s.id,
              code: s.code,
              professor: s.professor,
              professor_rating: s.professor_rating,
              modality: s.modality,
              mask: s.mask,
            })),
          })),
          blocked_mask: nextBlocked,
          weights: nextWeights,
        };

        const { result } = await optimizeSchedule(payload);
        setSolverResult(result);
        setSelectedRankIndex(0);
      } finally {
        setIsOptimizing(false);
      }
    },
    []
  );

  // Pantalla 1 -> Pantalla 2 (Subida de .html desde Onboarding)
  const handleOnboardingHtmlParsed = (result: MiUlimaParseResult) => {
    setCourses(result.courses);
    setImportSummary(result);
    setBlockedMask(EMPTY_WEEK_MASK());
    setScreen('wizard');
  };

  // Pantalla 2 -> Pantalla 3 (Completar Wizard y correr C++ WASM automáticamente)
  const handleWizardComplete = (selectedCourses: Course[], nextWeights: Weights) => {
    setCourses(selectedCourses);
    setWeights(nextWeights);
    setScreen('workspace');
    void runOptimization(selectedCourses, blockedMask, nextWeights);
    const activeCount = selectedCourses.filter((c) => c.active).length;
    showToast(`Horario óptimo generado para ${activeCount} cursos`);
  };

  // Desde Workspace o Mi Malla: subir otro .html abre el Wizard en Armar Horario
  const handleConfirmUlimaModalImport = (
    importedCourses: Course[],
    parseResult: MiUlimaParseResult
  ) => {
    setCourses(importedCourses);
    setImportSummary(parseResult);
    setBlockedMask(EMPTY_WEEK_MASK());
    setImportUlimaOpen(false);
    setActiveTab('schedule');
    setScreen('wizard');
  };

  const handleToggleCourse = (courseId: string) => {
    const next = courses.map((c) =>
      c.id === courseId ? { ...c, active: !c.active } : c
    );
    setCourses(next);
    void runOptimization(next, blockedMask, weights);
  };

  const handleDeleteCourse = (courseId: string) => {
    const next = courses.filter((c) => c.id !== courseId);
    setCourses(next);
    void runOptimization(next, blockedMask, weights);
    showToast('Curso eliminado del ciclo', 'info');
  };

  const handleSaveCourse = (saved: Course) => {
    const exists = courses.some((c) => c.id === saved.id);
    const next = exists
      ? courses.map((c) => (c.id === saved.id ? saved : c))
      : [...courses, saved];
    setCourses(next);
    setModalOpen(false);
    setEditingCourse(null);
    void runOptimization(next, blockedMask, weights);
    showToast(exists ? `Curso ${saved.code} actualizado` : `Curso ${saved.code} agregado`);
  };

  const handleWeightChange = (key: keyof Weights, value: number) => {
    const next = { ...weights, [key]: value };
    setWeights(next);
    void runOptimization(courses, blockedMask, next);
  };

  const handleToggleBlockedSlot = (day: number, slot: number) => {
    const next = toggleSlotInMask(blockedMask, day, slot);
    setBlockedMask(next);
    void runOptimization(courses, next, weights);
  };

  const handleClearBlocked = () => {
    const empty = EMPTY_WEEK_MASK();
    setBlockedMask(empty);
    void runOptimization(courses, empty, weights);
    showToast('Franjas bloqueadas limpiadas', 'info');
  };

  const handleExportJson = () => {
    const data: OptiHoraExportSchema = {
      version: 1,
      exportedAt: new Date().toISOString(),
      courses,
      blocked_mask: blockedMask,
      weights,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'optihora-config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Configuración exportada a optihora-config.json');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<OptiHoraExportSchema>;
      if (!Array.isArray(parsed.courses)) {
        throw new Error('El JSON debe incluir un arreglo "courses".');
      }

      const normalizedCourses: Course[] = parsed.courses.map((c, idx) => ({
        id: c.id || `CUR-${idx + 1}`,
        code: c.code || c.id || `CUR${idx + 1}`,
        name: c.name || `Curso ${idx + 1}`,
        color: c.color || 'orange',
        active: c.active ?? true,
        credits: c.credits,
        level: c.level,
        category: c.category,
        sections: (c.sections ?? []).map((s, sIdx) => {
          const blocks =
            Array.isArray(s.blocks) && s.blocks.length > 0
              ? s.blocks
              : Array.isArray(s.mask)
                ? maskToBlocks(s.mask as WeekMask)
                : [];
          const mask =
            blocks.length > 0
              ? blocksToMask(blocks)
              : ((s.mask as WeekMask) ?? EMPTY_WEEK_MASK());
          return {
            id: s.id || `${c.id || idx}-S${sIdx + 1}`,
            code: s.code || `Sec. ${sIdx + 1}`,
            professor: s.professor || 'Por asignar',
            professor_rating: Number(s.professor_rating) || 3.5,
            modality: s.modality === 'Virtual' ? 'Virtual' : 'Presencial',
            classroom: s.classroom,
            blocks,
            mask,
          };
        }),
      }));

      const nextBlocked: WeekMask =
        Array.isArray(parsed.blocked_mask) && parsed.blocked_mask.length === 6
          ? [
              parsed.blocked_mask[0] >>> 0,
              parsed.blocked_mask[1] >>> 0,
              parsed.blocked_mask[2] >>> 0,
              parsed.blocked_mask[3] >>> 0,
              parsed.blocked_mask[4] >>> 0,
              parsed.blocked_mask[5] >>> 0,
            ]
          : EMPTY_WEEK_MASK();

      const nextWeights: Weights = {
        weight_min_gaps: parsed.weights?.weight_min_gaps ?? DEFAULT_WEIGHTS.weight_min_gaps,
        weight_free_days: parsed.weights?.weight_free_days ?? DEFAULT_WEIGHTS.weight_free_days,
        weight_no_early: parsed.weights?.weight_no_early ?? DEFAULT_WEIGHTS.weight_no_early,
        weight_no_late: parsed.weights?.weight_no_late ?? DEFAULT_WEIGHTS.weight_no_late,
        weight_professor: parsed.weights?.weight_professor ?? DEFAULT_WEIGHTS.weight_professor,
      };

      setCourses(normalizedCourses);
      setBlockedMask(nextBlocked);
      setWeights(nextWeights);
      await runOptimization(normalizedCourses, nextBlocked, nextWeights);
      showToast(`Importado correctamente (${normalizedCourses.length} cursos)`);
    } catch (err) {
      showToast(
        err instanceof Error ? `Error al importar JSON: ${err.message}` : 'Archivo JSON inválido',
        'info'
      );
    }
  };

  const activeSolution = solverResult?.solutions[selectedRankIndex] ?? null;

  const eligibleCodes = useMemo(() => {
    if (!importSummary) return new Set<string>();
    return new Set(importSummary.courses.map((c) => c.code.trim()));
  }, [importSummary]);

  const handleExportIcs = () => {
    if (!activeSolution) return;
    downloadICS(courses, activeSolution);
    showToast(`Descargado OptiHora_Opcion_${activeSolution.rank}.ics para Google Calendar`);
  };

  // Pestaña: Mi Malla Curricular
  if (activeTab === 'malla') {
    return (
      <div className="min-h-screen bg-[#F5F6F8] text-[#111827]">
        <TopBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          canExportIcs={false}
          showScheduleActions={false}
          onGoHome={() => {
            setActiveTab('schedule');
            setScreen('onboarding');
          }}
          onOpenWizard={() => {
            setActiveTab('schedule');
            setScreen('wizard');
          }}
          onOpenImportUlima={() => setImportUlimaOpen(true)}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onExportIcs={handleExportIcs}
        />

        <MallaView
          eligibleCodes={eligibleCodes}
          hasUploadedUlima={Boolean(importSummary)}
          detectedSpecialty={importSummary?.meta.specialty ?? null}
        />

        {importUlimaOpen && (
          <ImportUlimaModal
            onClose={() => setImportUlimaOpen(false)}
            onConfirmImport={handleConfirmUlimaModalImport}
          />
        )}
      </div>
    );
  }

  // Pantalla 1: Onboarding y subida de .html
  if (screen === 'onboarding') {
    return (
      <OnboardingScreen
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onHtmlParsed={handleOnboardingHtmlParsed}
      />
    );
  }

  // Pantalla 2: Wizard Post-Subida (Cursos + Preguntas de Preferencias)
  if (screen === 'wizard') {
    return (
      <PreferencesWizard
        activeTab={activeTab}
        onTabChange={setActiveTab}
        courses={courses}
        initialWeights={weights}
        importSummary={importSummary}
        onBackToOnboarding={() => setScreen('onboarding')}
        onComplete={handleWizardComplete}
      />
    );
  }

  // Pantalla 3: Workspace de Resultados y Ajuste Fino
  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#111827]">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        canExportIcs={Boolean(activeSolution)}
        onGoHome={() => setScreen('onboarding')}
        onOpenWizard={() => setScreen('wizard')}
        onOpenImportUlima={() => setImportUlimaOpen(true)}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onExportIcs={handleExportIcs}
      />

      <main className="mx-auto grid max-w-[1600px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <ConfigPanel
          courses={courses}
          weights={weights}
          isOptimizing={isOptimizing}
          onToggleCourse={handleToggleCourse}
          onAddCourse={() => {
            setEditingCourse(null);
            setModalOpen(true);
          }}
          onEditCourse={(course) => {
            setEditingCourse(course);
            setModalOpen(true);
          }}
          onDeleteCourse={handleDeleteCourse}
          onWeightChange={handleWeightChange}
          onOptimize={() => void runOptimization(courses, blockedMask, weights)}
          onInspectSection={(course, section) => setInspectedTarget({ course, section })}
        />

        <WeeklyGrid
          courses={courses}
          solverResult={solverResult}
          selectedRankIndex={selectedRankIndex}
          blockedMask={blockedMask}
          onSelectRankIndex={setSelectedRankIndex}
          onToggleBlockedSlot={handleToggleBlockedSlot}
          onClearBlocked={handleClearBlocked}
          onInspectSection={(course, section) => setInspectedTarget({ course, section })}
        />
      </main>

      {modalOpen && (
        <CourseModal
          initialCourse={editingCourse}
          onClose={() => {
            setModalOpen(false);
            setEditingCourse(null);
          }}
          onSave={handleSaveCourse}
        />
      )}

      {importUlimaOpen && (
        <ImportUlimaModal
          onClose={() => setImportUlimaOpen(false)}
          onConfirmImport={handleConfirmUlimaModalImport}
        />
      )}

      {inspectedTarget && (
        <ProfessorDetailModal
          course={inspectedTarget.course}
          section={inspectedTarget.section}
          onClose={() => setInspectedTarget(null)}
        />
      )}

      {/* Clean Light Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#111827] shadow-elevated">
          {toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <Info className="h-4 w-4 text-[#F26522]" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
