/** Команди застосунку, спільні для головного меню, панелі інструментів і гарячих клавіш. */
import { editorBridge } from '../editor/editor-bridge';
import { openTextFile, sanitizeFileName, saveFile } from '../export/export-manager';
import { detectDiagramKind, PROJECT_FILE_EXTENSION } from '../storage/project-manager';
import { useAppStore } from '../store/app-store';

const store = () => useAppStore.getState();

export async function saveProjectToFile(): Promise<void> {
    const json = store().exportProjectJson();
    const project = store().project;
    if (!json || !project) return;
    try {
        const name = await saveFile(new Blob([json], { type: 'application/json' }), `${sanitizeFileName(project.name)}${PROJECT_FILE_EXTENSION}`,
            'Проєкт UML Studio', 'application/json', ['.json']);
        if (name) store().toast('success', `Проєкт збережено у файл «${name}».`);
    } catch (e) {
        store().toast('error', `Не вдалося зберегти проєкт: ${e instanceof Error ? e.message : e}`);
    }
}

export async function openProjectFromFile(): Promise<void> {
    const file = await openTextFile('.json', 'Проєкт UML Studio');
    if (file) await store().importProjectFile(file.text);
}

export async function importDiagramFile(): Promise<void> {
    if (!store().project) return;
    const file = await openTextFile('.uml,.txt', 'Текстовий опис UML-діаграми');
    if (!file) return;
    const kind = detectDiagramKind(file.text);
    if (!kind) {
        store().toast('error', 'Файл не містить опису діаграми: перший рядок має задавати тип (classDiagram, useCaseDiagram, sequenceDiagram або activityDiagram).');
        return;
    }
    await store().createDiagram(kind, file.name.replace(/\.(uml|txt)$/i, ''), file.text);
}

export async function saveDiagramText(): Promise<void> {
    const { diagrams, activeId } = store();
    const d = diagrams.find(x => x.id === activeId);
    if (!d) return;
    const name = await saveFile(new Blob([d.source], { type: 'text/plain' }), `${sanitizeFileName(d.name)}.uml`, 'Текстовий опис діаграми', 'text/plain', ['.uml']);
    if (name) store().toast('success', `Текст діаграми збережено у файл «${name}».`);
}

export function openExport(): void {
    const { activeId, states } = store();
    if (!activeId) return;
    if (!states[activeId]?.layout) {
        store().toast('error', 'Немає що експортувати: виправте помилки в тексті діаграми.');
        return;
    }
    store().openDialog({ type: 'export' });
}

export function openSearch(): void {
    store().setSidebarTab('search');
}

export const undo = () => editorBridge.undo();
export const redo = () => editorBridge.redo();
export const findInText = () => editorBridge.find();
export const formatText = () => editorBridge.format();

/**
 * Латинська літера фізичної клавіші. Використовується e.code (позиція клавіші на клавіатурі),
 * а не e.key (символ із поточної розкладки), тому комбінації працюють в українській,
 * російській та будь-якій іншій розкладці: Ctrl+S у кириличній розкладці дає key «і»/«ы», але code «KeyS».
 */
export function physicalKey(e: KeyboardEvent): string {
    if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(e.code)) return e.code.slice(5);
    return e.key.toLowerCase();
}

/** Глобальні гарячі клавіші. */
export function installShortcuts(): () => void {
    const onKey = (e: KeyboardEvent) => {
        const ctrl = e.ctrlKey || e.metaKey;
        const key = physicalKey(e);
        const hasProject = !!store().project;
        if (e.key === 'F1') { e.preventDefault(); store().openDialog({ type: 'help' }); return; }
        if (!ctrl) return;
        if (key === 's' && !e.shiftKey && hasProject) { e.preventDefault(); void saveProjectToFile(); }
        else if (key === 'o') { e.preventDefault(); void openProjectFromFile(); }
        else if (key === 'n' && hasProject) { e.preventDefault(); store().openDialog({ type: 'newDiagram' }); }
        else if (key === 'e' && hasProject) { e.preventDefault(); openExport(); }
        else if (key === 'f' && e.shiftKey && hasProject) { e.preventDefault(); openSearch(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
}
