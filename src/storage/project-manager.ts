/**
 * Project Manager: створення, відкриття, збереження та видалення проєктів,
 * а також імпорт/експорт проєкту у файл внутрішнього формату JSON.
 *
 * Усі операції зміни виконуються в транзакціях IndexedDB, щоб зберегти
 * цілісність даних (проєкт і його діаграми змінюються атомарно).
 */
import { DIAGRAM_KINDS, type DiagramKind } from '../model/uml-model';
import { DEMO_DIAGRAMS, EMPTY_TEMPLATES } from '../model/samples';
import {
    db, DEFAULT_PROJECT_SETTINGS, newId, setSetting,
    type DiagramRecord, type DiagramView, type ProjectRecord, type ProjectSettings,
} from './db';

export const PROJECT_FILE_FORMAT = 'uml-studio-project';
export const PROJECT_FILE_VERSION = 1;
export const PROJECT_FILE_EXTENSION = '.umlproj.json';

/** Структура файлу проєкту (внутрішній формат JSON). */
export interface ProjectFile {
    format: typeof PROJECT_FILE_FORMAT;
    version: number;
    name: string;
    createdAt: string;
    savedAt: string;
    settings: ProjectSettings;
    diagrams: { name: string; kind: DiagramKind; source: string; view?: DiagramView }[];
}

export class ProjectFileError extends Error {}

export async function listProjects(): Promise<(ProjectRecord & { diagramCount: number })[]> {
    const projects = await db.projects.orderBy('updatedAt').reverse().toArray();
    return Promise.all(projects.map(async p => ({ ...p, diagramCount: await db.diagrams.where('projectId').equals(p.id).count() })));
}

export async function loadProject(id: string): Promise<{ project: ProjectRecord; diagrams: DiagramRecord[] } | undefined> {
    const project = await db.projects.get(id);
    if (!project) return undefined;
    const diagrams = await db.diagrams.where('projectId').equals(id).sortBy('order');
    await setSetting('lastProjectId', id);
    return { project: { ...project, settings: { ...DEFAULT_PROJECT_SETTINGS, ...project.settings } }, diagrams };
}

export async function createProject(name: string, withDemo: boolean): Promise<string> {
    const now = Date.now();
    const project: ProjectRecord = { id: newId(), name: name.trim() || 'Новий проєкт', createdAt: now, updatedAt: now, settings: { ...DEFAULT_PROJECT_SETTINGS } };
    const diagrams: DiagramRecord[] = (withDemo ? DEMO_DIAGRAMS : []).map((d, i) => ({
        id: newId(), projectId: project.id, name: d.name, kind: d.kind, source: d.source, order: i, createdAt: now, updatedAt: now,
    }));
    await db.transaction('rw', db.projects, db.diagrams, async () => {
        await db.projects.add(project);
        if (diagrams.length) await db.diagrams.bulkAdd(diagrams);
    });
    return project.id;
}

export async function renameProject(id: string, name: string): Promise<void> {
    await db.projects.update(id, { name: name.trim(), updatedAt: Date.now() });
}

export async function updateProjectSettings(id: string, settings: ProjectSettings): Promise<void> {
    await db.projects.update(id, { settings, updatedAt: Date.now() });
}

export async function deleteProject(id: string): Promise<void> {
    await db.transaction('rw', db.projects, db.diagrams, async () => {
        await db.diagrams.where('projectId').equals(id).delete();
        await db.projects.delete(id);
    });
}

async function touchProject(projectId: string): Promise<void> {
    await db.projects.update(projectId, { updatedAt: Date.now() });
}

export async function createDiagram(projectId: string, kind: DiagramKind, name: string, source?: string): Promise<DiagramRecord> {
    const now = Date.now();
    const count = await db.diagrams.where('projectId').equals(projectId).count();
    const diagram: DiagramRecord = {
        id: newId(), projectId, kind, name: name.trim() || DIAGRAM_KINDS.find(k => k.kind === kind)!.title,
        source: source ?? EMPTY_TEMPLATES[kind], order: count, createdAt: now, updatedAt: now,
    };
    await db.transaction('rw', db.projects, db.diagrams, async () => {
        await db.diagrams.add(diagram);
        await touchProject(projectId);
    });
    return diagram;
}

export async function saveDiagramSource(id: string, source: string): Promise<void> {
    const diagram = await db.diagrams.get(id);
    if (!diagram) return;
    await db.transaction('rw', db.projects, db.diagrams, async () => {
        await db.diagrams.update(id, { source, updatedAt: Date.now() });
        await touchProject(diagram.projectId);
    });
}

export async function saveDiagramView(id: string, view: DiagramView): Promise<void> {
    await db.diagrams.update(id, { view });
}

export async function renameDiagram(id: string, name: string): Promise<void> {
    await db.diagrams.update(id, { name: name.trim(), updatedAt: Date.now() });
}

export async function duplicateDiagram(id: string): Promise<DiagramRecord | undefined> {
    const original = await db.diagrams.get(id);
    if (!original) return undefined;
    return createDiagram(original.projectId, original.kind, `${original.name} (копія)`, original.source);
}

export async function deleteDiagram(id: string): Promise<void> {
    const diagram = await db.diagrams.get(id);
    if (!diagram) return;
    await db.transaction('rw', db.projects, db.diagrams, async () => {
        await db.diagrams.delete(id);
        const rest = await db.diagrams.where('projectId').equals(diagram.projectId).sortBy('order');
        await Promise.all(rest.map((d, i) => db.diagrams.update(d.id, { order: i })));
        await touchProject(diagram.projectId);
    });
}

export async function reorderDiagrams(ids: string[]): Promise<void> {
    await db.transaction('rw', db.diagrams, async () => {
        await Promise.all(ids.map((id, i) => db.diagrams.update(id, { order: i })));
    });
}

/** Серіалізує проєкт у внутрішній формат JSON. */
export function serializeProject(project: ProjectRecord, diagrams: DiagramRecord[]): string {
    const file: ProjectFile = {
        format: PROJECT_FILE_FORMAT,
        version: PROJECT_FILE_VERSION,
        name: project.name,
        createdAt: new Date(project.createdAt).toISOString(),
        savedAt: new Date().toISOString(),
        settings: project.settings,
        diagrams: [...diagrams].sort((a, b) => a.order - b.order).map(d => ({ name: d.name, kind: d.kind, source: d.source, view: d.view })),
    };
    return JSON.stringify(file, null, 2);
}

/** Перевіряє структуру файлу проєкту (контроль вхідних даних). */
export function parseProjectFile(text: string): ProjectFile {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        throw new ProjectFileError('Файл не є коректним JSON-документом.');
    }
    const f = data as Partial<ProjectFile>;
    if (!f || typeof f !== 'object' || f.format !== PROJECT_FILE_FORMAT) {
        throw new ProjectFileError('Файл не є проєктом UML Studio.');
    }
    if (typeof f.version !== 'number' || f.version > PROJECT_FILE_VERSION) {
        throw new ProjectFileError(`Непідтримувана версія формату проєкту: ${String(f.version)}.`);
    }
    if (typeof f.name !== 'string' || !Array.isArray(f.diagrams)) {
        throw new ProjectFileError('У файлі проєкту відсутня назва або перелік діаграм.');
    }
    const kinds = new Set(DIAGRAM_KINDS.map(k => k.kind));
    f.diagrams.forEach((d, i) => {
        if (!d || typeof d.name !== 'string' || typeof d.source !== 'string' || !kinds.has(d.kind)) {
            throw new ProjectFileError(`Діаграма №${i + 1} у файлі має некоректну структуру.`);
        }
    });
    return {
        format: PROJECT_FILE_FORMAT, version: f.version, name: f.name,
        createdAt: f.createdAt ?? new Date().toISOString(), savedAt: f.savedAt ?? new Date().toISOString(),
        settings: { ...DEFAULT_PROJECT_SETTINGS, ...(f.settings ?? {}) }, diagrams: f.diagrams,
    };
}

/** Імпортує проєкт із файлу як новий проєкт у локальному сховищі. */
export async function importProject(text: string): Promise<string> {
    const file = parseProjectFile(text);
    const now = Date.now();
    const created = Date.parse(file.createdAt);
    const project: ProjectRecord = { id: newId(), name: file.name, createdAt: isNaN(created) ? now : created, updatedAt: now, settings: file.settings };
    const diagrams: DiagramRecord[] = file.diagrams.map((d, i) => ({
        id: newId(), projectId: project.id, name: d.name, kind: d.kind, source: d.source, view: d.view, order: i, createdAt: now, updatedAt: now,
    }));
    await db.transaction('rw', db.projects, db.diagrams, async () => {
        await db.projects.add(project);
        if (diagrams.length) await db.diagrams.bulkAdd(diagrams);
    });
    return project.id;
}

/** Визначає тип діаграми за першим значущим словом текстового файлу .uml. */
export function detectDiagramKind(source: string): DiagramKind | undefined {
    const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').trim();
    const word = /^(\w+)/.exec(text)?.[1];
    return DIAGRAM_KINDS.find(k => k.kind === word)?.kind;
}
