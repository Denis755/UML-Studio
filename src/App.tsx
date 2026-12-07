/** UI Shell: головна оболонка застосунку. */
import { useEffect, useRef, useState } from 'react';
import { installShortcuts } from './app/commands';
import { CanvasEditor } from './components/CanvasEditor';
import { CodeEditor } from './components/CodeEditor';
import { Dialogs } from './components/Dialogs';
import { Icon } from './components/Icon';
import { MenuBar, Toolbar } from './components/MenuBar';
import { ProblemsPanel } from './components/ProblemsPanel';
import { ProjectTree } from './components/ProjectTree';
import { SearchPanel } from './components/SearchPanel';
import { DIAGRAM_KINDS, countBySeverity } from './model/uml-model';
import { getSetting, setSetting } from './storage/db';
import { createProject } from './storage/project-manager';
import { useActiveDiagram, useAppStore } from './store/app-store';

function StatusBar() {
    const diagram = useActiveDiagram();
    const state = useAppStore(s => (s.activeId ? s.states[s.activeId] : undefined));
    const saveStatus = useAppStore(s => s.saveStatus);
    const cursor = useAppStore(s => s.cursor);
    const zoom = useAppStore(s => s.zoom);
    const model = state?.analysis?.model;
    const counts = countBySeverity(state?.analysis?.diagnostics ?? []);
    const elements = model?.nodes.filter(n => n.kind !== 'system').length ?? 0;
    return (
        <div className="statusbar">
            <span className={`status-save ${saveStatus}`}>{saveStatus === 'saved' ? '● Усі зміни збережено' : '○ Збереження…'}</span>
            {diagram && <>
                <span>{DIAGRAM_KINDS.find(k => k.kind === diagram.kind)?.title}</span>
                <span>Елементів: {elements}</span>
                <span>Зв'язків: {model?.edges.length ?? 0}</span>
                <span className={counts.error ? 'status-error' : ''}>Помилок: {counts.error}</span>
                <span className={counts.warning ? 'status-warning' : ''}>Попереджень: {counts.warning}</span>
            </>}
            <span className="statusbar-spacer" />
            {diagram && <>
                <span>Рядок {cursor.line}, стовпець {cursor.column}</span>
                <span>Масштаб: {Math.round(zoom * 100)}%</span>
            </>}
            <span>UTF-8 · UML DSL</span>
        </div>
    );
}

function Toasts() {
    const toasts = useAppStore(s => s.toasts);
    return (
        <div className="toasts">
            {toasts.map(t => (
                <div key={t.id} className={`toast toast-${t.kind}`} onClick={() => useAppStore.getState().dismissToast(t.id)}>
                    <Icon name={t.kind === 'success' ? 'check' : t.kind === 'error' ? 'error' : 'info'} />
                    <span>{t.text}</span>
                </div>
            ))}
        </div>
    );
}

function Splitter({ onDrag }: { onDrag: (dx: number) => void }) {
    const start = useRef<number | null>(null);
    useEffect(() => {
        const move = (e: MouseEvent) => {
            if (start.current === null) return;
            onDrag(e.clientX - start.current);
            start.current = e.clientX;
        };
        const up = () => { start.current = null; document.body.classList.remove('resizing'); };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    }, [onDrag]);
    return <div className="splitter" onMouseDown={e => { start.current = e.clientX; document.body.classList.add('resizing'); e.preventDefault(); }} />;
}

function Workspace() {
    const diagram = useActiveDiagram();
    const tab = useAppStore(s => s.sidebarTab);
    const [editorWidth, setEditorWidth] = useState(() => Math.round(window.innerWidth * 0.36));
    const [sidebarWidth, setSidebarWidth] = useState(260);
    return (
        <div className="main">
            <aside className="sidebar" style={{ width: sidebarWidth }}>
                <div className="sidebar-tabs">
                    <button className={tab === 'project' ? 'selected' : ''} onClick={() => useAppStore.getState().setSidebarTab('project')}><Icon name="project" size={14} /> Проєкт</button>
                    <button className={tab === 'search' ? 'selected' : ''} onClick={() => useAppStore.getState().setSidebarTab('search')}><Icon name="search" size={14} /> Пошук</button>
                </div>
                {tab === 'project' ? <ProjectTree /> : <SearchPanel />}
            </aside>
            <Splitter onDrag={dx => setSidebarWidth(w => Math.min(480, Math.max(180, w + dx)))} />
            <section className="editor-pane" style={{ width: editorWidth }}>
                <div className="pane-header">
                    <Icon name={diagram?.kind ?? 'element'} size={14} />
                    <span>{diagram ? diagram.name : 'Немає відкритої діаграми'}</span>
                    {diagram && <span className="pane-sub">{diagram.name.replace(/[\\/:*?"<>|]+/g, '_')}.uml</span>}
                </div>
                <div className="editor-host">
                    <CodeEditor />
                    {!diagram && <div className="editor-placeholder">Текстовий опис з'явиться тут після вибору діаграми</div>}
                </div>
                <ProblemsPanel />
            </section>
            <Splitter onDrag={dx => setEditorWidth(w => Math.min(window.innerWidth - 400, Math.max(260, w + dx)))} />
            <section className="canvas-pane">
                <div className="pane-header">
                    <Icon name="fit" size={14} />
                    <span>Візуальне подання</span>
                    <span className="pane-sub">коліщатко — масштаб, перетягування — переміщення, клік по елементу — перехід до тексту</span>
                </div>
                <CanvasEditor />
            </section>
        </div>
    );
}

/** Захист від повторного запуску ініціалізації (StrictMode викликає ефекти двічі). */
let startupDone = false;

export function App() {
    const project = useAppStore(s => s.project);
    const [ready, setReady] = useState(false);

    useEffect(() => installShortcuts(), []);

    // Під час запуску відкриваємо останній проєкт; при першому запуску створюємо демонстраційний.
    useEffect(() => {
        if (startupDone) { setReady(true); return; }
        startupDone = true;
        (async () => {
            const store = useAppStore.getState();
            try {
                const lastId = await getSetting<string>('lastProjectId');
                if (lastId) {
                    await store.openProject(lastId);
                } else {
                    const firstRun = !(await getSetting<boolean>('initialized'));
                    if (firstRun) {
                        await setSetting('initialized', true);
                        const id = await createProject('Демонстраційний проєкт', true);
                        await store.openProject(id);
                    } else {
                        store.openDialog({ type: 'projects' });
                    }
                }
            } catch {
                store.openDialog({ type: 'projects' });
            } finally {
                setReady(true);
            }
        })();
    }, []);

    return (
        <div className="app">
            <MenuBar />
            {project ? <>
                <Toolbar />
                <Workspace />
                <StatusBar />
            </> : (
                <div className="start-screen">{ready ? null : 'Завантаження…'}</div>
            )}
            <Dialogs />
            <Toasts />
        </div>
    );
}
