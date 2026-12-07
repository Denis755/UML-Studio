/**
 * Browser Storage: локальна база даних IndexedDB (через Dexie.js).
 *
 * Сховища (object stores):
 *  - projects  — проєкти (назва, дати, налаштування);
 *  - diagrams  — діаграми проєктів (тип, назва, текстовий опис, параметри вигляду);
 *  - settings  — налаштування застосунку (ключ-значення).
 */
import Dexie, { type EntityTable } from 'dexie';
import type { DiagramKind } from '../model/uml-model';

export interface ProjectSettings {
    /** Масштаб PNG-експорту за замовчуванням (1, 2, 3, 4). */
    exportScale: number;
    /** Прозорий фон експортованих зображень. */
    exportTransparent: boolean;
    /** Розмір шрифту текстового редактора. */
    editorFontSize: number;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
    exportScale: 2,
    exportTransparent: false,
    editorFontSize: 14,
};

export interface ProjectRecord {
    id: string;
    name: string;
    createdAt: number;
    updatedAt: number;
    settings: ProjectSettings;
}

export interface DiagramView {
    zoom: number;
    panX: number;
    panY: number;
}

export interface DiagramRecord {
    id: string;
    projectId: string;
    name: string;
    kind: DiagramKind;
    source: string;
    order: number;
    createdAt: number;
    updatedAt: number;
    view?: DiagramView;
}

export interface SettingRecord {
    key: string;
    value: unknown;
}

export class UmlStudioDatabase extends Dexie {
    projects!: EntityTable<ProjectRecord, 'id'>;
    diagrams!: EntityTable<DiagramRecord, 'id'>;
    settings!: EntityTable<SettingRecord, 'key'>;

    constructor() {
        super('uml-studio');
        this.version(1).stores({
            projects: 'id, name, updatedAt',
            diagrams: 'id, projectId, [projectId+order], name, kind',
            settings: 'key',
        });
    }
}

export const db = new UmlStudioDatabase();

export function newId(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getSetting<T>(key: string): Promise<T | undefined> {
    return (await db.settings.get(key))?.value as T | undefined;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
    await db.settings.put({ key, value });
}
