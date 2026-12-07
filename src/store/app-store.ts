/**
 * Глобальний стан застосунку (Zustand) та Model Manager.
 *
 * Model Manager є єдиним джерелом істини: зберігає текстові описи діаграм,
 * результати їх аналізу (UML-модель + діагностика) і компонування,
 * а компоненти інтерфейсу (редактор коду, полотно, панель проблем, пошук)
 * підписуються на потрібні їм частини стану.
 */
import { create } from 'zustand';
import { analyzeDsl } from '../language/uml-analyzer';
import { layoutModel, type LayoutResult } from '../layout/layout-engine';
import type { AnalysisResult, DiagramKind, SourceRange } from '../model/uml-model';
import { getSetting, setSetting, type DiagramRecord, type DiagramView, type ProjectRecord, type ProjectSettings } from '../storage/db';
import * as pm from '../storage/project-manager';
import { editorBridge } from '../editor/editor-bridge';

export interface DiagramState {
    analysis?: AnalysisResult;
    layout?: LayoutResult;
    /** Діаграму не оновлено через синтаксичні помилки (показано останню коректну версію). */
    stale: boolean;
    version: number;
}

export type ToastKind = 'success' | 'error' | 'info';
export interface Toast { id: number; kind: ToastKind; text: string }

export type DialogState =
    | { type: 'projects' }
    | { type: 'newProject' }
    | { type: 'newDiagram'; kind?: DiagramKind }
    | { type: 'renameDiagram'; id: string }
    | { type: 'renameProject' }
    | { type: 'confirmDeleteDiagram'; id: string }
    | { type: 'confirmDeleteProject'; id: string; name: string }
    | { type: 'export' }
    | { type: 'settings' }
    | { type: 'help' }
    | { type: 'about' };

export interface Selection { diagramId: string; elementId: string }

interface AppState {
    project: ProjectRecord | null;
    diagrams: DiagramRecord[];
    activeId: string | null;
    states: Record<string, DiagramState>;
    selection: Selection | null;
    toasts: Toast[];
    dialog: DialogState | null;
    sidebarTab: 'project' | 'search';
    saveStatus: 'saved' | 'saving';
    cursor: { line: number; column: number };
    fitRequest: number;
    zoom: number;
    problemsOpen: boolean;

    openProject(id: string): Promise<void>;
    closeProject(): void;
    createProject(name: string, withDemo: boolean): Promise<void>;
    importProjectFile(text: string): Promise<void>;
    renameProject(name: string): Promise<void>;
    deleteProject(id: string): Promise<void>;
    updateSettings(settings: ProjectSettings): Promise<void>;
    exportProjectJson(): string | undefined;

    createDiagram(kind: DiagramKind, name: string, source?: string): Promise<void>;
    renameDiagram(id: string, name: string): Promise<void>;
    duplicateDiagram(id: string): Promise<void>;
    deleteDiagram(id: string): Promise<void>;
    moveDiagram(id: string, delta: number): Promise<void>;
    setActive(id: string): void;
    updateSource(id: string, source: string): void;
    saveView(id: string, view: DiagramView): void;

    select(selection: Selection | null, reveal?: boolean): void;
    revealInEditor(diagramId: string, range: SourceRange, elementId?: string): void;
    requestFit(): void;

    toast(kind: ToastKind, text: string): void;
    dismissToast(id: number): void;
    openDialog(dialog: DialogState | null): void;
    setSidebarTab(tab: 'project' | 'search'): void;
    setCursor(line: number, column: number): void;
    setZoom(zoom: number): void;
    toggleProblems(open?: boolean): void;
}

const ANALYSIS_DELAY = 250;
const SAVE_DELAY = 600;
const analysisTimers = new Map<string, ReturnType<typeof setTimeout>>();
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
const viewTimers = new Map<string, ReturnType<typeof setTimeout>>();
let toastCounter = 0;

export const useAppStore = create<AppState>((set, get) => {
    /** Аналіз тексту діаграми та перерахунок компонування. */
    async function analyze(id: string): Promise<void> {
        const diagram = get().diagrams.find(d => d.id === id);
        if (!diagram) return;
        const version = (get().states[id]?.version ?? 0) + 1;
        set(s => ({ states: { ...s.states, [id]: { ...(s.states[id] ?? { stale: false }), version } } }));
        const analysis = await analyzeDsl(diagram.source);
        let layout: LayoutResult | undefined;
        let stale = false;
        const prev = get().states[id];
        if (analysis.model && !analysis.hasSyntaxErrors) {
            try {
                layout = await layoutModel(analysis.model);
            } catch (e) {
                console.error(e);
                layout = prev?.layout;
                stale = true;
            }
        } else {
            layout = prev?.layout;
            stale = true;
        }
        if (get().states[id]?.version !== version) return; // з'явилася новіша версія тексту
        set(s => ({ states: { ...s.states, [id]: { analysis, layout, stale, version } } }));
    }

    function scheduleAnalysis(id: string, delay = ANALYSIS_DELAY): void {
        clearTimeout(analysisTimers.get(id));
        analysisTimers.set(id, setTimeout(() => { void analyze(id); }, delay));
    }

    function flushSaves(): void {
        for (const [id, timer] of saveTimers) {
            clearTimeout(timer);
            const d = get().diagrams.find(x => x.id === id);
            if (d) void pm.saveDiagramSource(id, d.source);
        }
        saveTimers.clear();
    }

    async function reload(projectId: string, activeId?: string | null): Promise<void> {
        const loaded = await pm.loadProject(projectId);
        if (!loaded) throw new Error('Проєкт не знайдено.');
        const active = activeId && loaded.diagrams.some(d => d.id === activeId) ? activeId : loaded.diagrams[0]?.id ?? null;
        const remembered = activeId === undefined ? await getSetting<string>(`lastDiagram:${projectId}`) : undefined;
        const initial = remembered && loaded.diagrams.some(d => d.id === remembered) ? remembered : active;
        set(s => ({ project: loaded.project, diagrams: loaded.diagrams, activeId: initial, states: s.project?.id === projectId ? s.states : {} }));
        for (const d of loaded.diagrams) if (!get().states[d.id]?.analysis) void analyze(d.id);
    }

    return {
        project: null,
        diagrams: [],
        activeId: null,
        states: {},
        selection: null,
        toasts: [],
        dialog: null,
        sidebarTab: 'project',
        saveStatus: 'saved',
        cursor: { line: 1, column: 1 },
        fitRequest: 0,
        zoom: 1,
        problemsOpen: true,

        async openProject(id) {
            flushSaves();
            editorBridge.disposeModels();
            set({ states: {}, selection: null, project: null });
            await reload(id);
            set({ dialog: null });
            get().toast('info', `Відкрито проєкт «${get().project?.name}».`);
        },

        closeProject() {
            flushSaves();
            editorBridge.disposeModels();
            set({ project: null, diagrams: [], activeId: null, states: {}, selection: null, dialog: { type: 'projects' } });
        },

        async createProject(name, withDemo) {
            const id = await pm.createProject(name, withDemo);
            await get().openProject(id);
            get().toast('success', `Проєкт «${name}» створено.`);
        },

        async importProjectFile(text) {
            try {
                const id = await pm.importProject(text);
                await get().openProject(id);
                get().toast('success', 'Проєкт відкрито з файлу.');
            } catch (e) {
                get().toast('error', e instanceof Error ? e.message : String(e));
            }
        },

        async renameProject(name) {
            const project = get().project;
            if (!project || !name.trim()) return;
            await pm.renameProject(project.id, name);
            set({ project: { ...project, name: name.trim() } });
        },

        async deleteProject(id) {
            await pm.deleteProject(id);
            if (get().project?.id === id) get().closeProject();
            get().toast('info', 'Проєкт видалено.');
        },

        async updateSettings(settings) {
            const project = get().project;
            if (!project) return;
            await pm.updateProjectSettings(project.id, settings);
            set({ project: { ...project, settings } });
            editorBridge.setFontSize(settings.editorFontSize);
        },

        exportProjectJson() {
            const { project, diagrams } = get();
            if (!project) return undefined;
            flushSaves();
            return pm.serializeProject(project, diagrams);
        },

        async createDiagram(kind, name, source) {
            const project = get().project;
            if (!project) return;
            const diagram = await pm.createDiagram(project.id, kind, name, source);
            set(s => ({ diagrams: [...s.diagrams, diagram], activeId: diagram.id, dialog: null, selection: null }));
            void analyze(diagram.id);
            get().toast('success', `Діаграму «${diagram.name}» створено.`);
        },

        async renameDiagram(id, name) {
            if (!name.trim()) return;
            await pm.renameDiagram(id, name);
            set(s => ({ diagrams: s.diagrams.map(d => (d.id === id ? { ...d, name: name.trim() } : d)), dialog: null }));
        },

        async duplicateDiagram(id) {
            flushSaves();
            const copy = await pm.duplicateDiagram(id);
            if (!copy) return;
            set(s => ({ diagrams: [...s.diagrams, copy], activeId: copy.id, selection: null }));
            void analyze(copy.id);
            get().toast('success', `Створено копію «${copy.name}».`);
        },

        async deleteDiagram(id) {
            const name = get().diagrams.find(d => d.id === id)?.name;
            clearTimeout(saveTimers.get(id));
            saveTimers.delete(id);
            await pm.deleteDiagram(id);
            editorBridge.disposeModel(id);
            set(s => {
                const diagrams = s.diagrams.filter(d => d.id !== id).map((d, i) => ({ ...d, order: i }));
                const states = { ...s.states };
                delete states[id];
                const activeId = s.activeId === id ? diagrams[0]?.id ?? null : s.activeId;
                return { diagrams, states, activeId, dialog: null, selection: s.selection?.diagramId === id ? null : s.selection };
            });
            get().toast('info', `Діаграму «${name}» видалено.`);
        },

        async moveDiagram(id, delta) {
            const list = [...get().diagrams];
            const i = list.findIndex(d => d.id === id);
            const j = i + delta;
            if (i < 0 || j < 0 || j >= list.length) return;
            [list[i], list[j]] = [list[j], list[i]];
            set({ diagrams: list.map((d, k) => ({ ...d, order: k })) });
            await pm.reorderDiagrams(list.map(d => d.id));
        },

        setActive(id) {
            if (get().activeId === id) return;
            set({ activeId: id, selection: null });
            const project = get().project;
            if (project) void setSetting(`lastDiagram:${project.id}`, id);
        },

        updateSource(id, source) {
            set(s => ({ diagrams: s.diagrams.map(d => (d.id === id ? { ...d, source, updatedAt: Date.now() } : d)), saveStatus: 'saving' }));
            scheduleAnalysis(id);
            clearTimeout(saveTimers.get(id));
            saveTimers.set(id, setTimeout(async () => {
                saveTimers.delete(id);
                const d = get().diagrams.find(x => x.id === id);
                if (d) await pm.saveDiagramSource(id, d.source);
                if (saveTimers.size === 0) set({ saveStatus: 'saved' });
            }, SAVE_DELAY));
        },

        saveView(id, view) {
            set(s => ({ diagrams: s.diagrams.map(d => (d.id === id ? { ...d, view } : d)) }));
            clearTimeout(viewTimers.get(id));
            viewTimers.set(id, setTimeout(() => { void pm.saveDiagramView(id, view); }, 800));
        },

        select(selection, reveal = false) {
            set({ selection });
            if (!selection || !reveal) return;
            const st = get().states[selection.diagramId];
            const model = st?.analysis?.model ?? undefined;
            const item = model?.nodes.find(n => n.id === selection.elementId) ?? model?.edges.find(e => e.id === selection.elementId);
            if (item) editorBridge.reveal(selection.diagramId, item.range);
        },

        revealInEditor(diagramId, range, elementId) {
            if (get().activeId !== diagramId) set({ activeId: diagramId });
            set({ selection: elementId ? { diagramId, elementId } : null });
            // Редактор перемикає модель асинхронно — відкладаємо перехід до рядка.
            setTimeout(() => editorBridge.reveal(diagramId, range), 30);
        },

        requestFit() {
            set(s => ({ fitRequest: s.fitRequest + 1 }));
        },

        toast(kind, text) {
            const id = ++toastCounter;
            set(s => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
            setTimeout(() => get().dismissToast(id), kind === 'error' ? 7000 : 3500);
        },

        dismissToast(id) {
            set(s => ({ toasts: s.toasts.filter(t => t.id !== id) }));
        },

        openDialog(dialog) {
            set({ dialog });
        },

        setSidebarTab(tab) {
            set({ sidebarTab: tab });
        },

        setCursor(line, column) {
            set({ cursor: { line, column } });
        },

        setZoom(zoom) {
            set({ zoom });
        },

        toggleProblems(open) {
            set(s => ({ problemsOpen: open ?? !s.problemsOpen }));
        },
    };
});

/** Збереження змін перед закриттям вікна. */
if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
        const { diagrams } = useAppStore.getState();
        for (const id of saveTimers.keys()) {
            const d = diagrams.find(x => x.id === id);
            if (d) void pm.saveDiagramSource(id, d.source);
        }
    });
}

export function useActiveDiagram(): DiagramRecord | undefined {
    return useAppStore(s => s.diagrams.find(d => d.id === s.activeId));
}
