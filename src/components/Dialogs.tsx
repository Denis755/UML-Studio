/** Діалогові вікна застосунку. */
import { useEffect, useState, type ReactNode } from 'react';
import * as cmd from '../app/commands';
import { DIAGRAM_KINDS, type DiagramKind } from '../model/uml-model';
import { listProjects } from '../storage/project-manager';
import type { ProjectRecord } from '../storage/db';
import { useAppStore } from '../store/app-store';
import { ExportDialog } from './ExportDialog';
import { HelpContent } from './HelpContent';
import { Icon } from './Icon';

export function Modal({ title, children, footer, onClose, wide, className }: {
    title: string; children: ReactNode; footer?: ReactNode; onClose?: () => void; wide?: boolean; className?: string;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose) onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    return (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose(); }}>
            <div className={`modal${wide ? ' modal-wide' : ''}${className ? ` ${className}` : ''}`} role="dialog" aria-label={title}>
                <div className="modal-header">
                    <h2>{title}</h2>
                    {onClose && <button className="icon-btn" onClick={onClose} title="Закрити (Esc)"><Icon name="x" /></button>}
                </div>
                <div className="modal-body">{children}</div>
                {footer && <div className="modal-footer">{footer}</div>}
            </div>
        </div>
    );
}

const close = () => useAppStore.getState().openDialog(null);

// ---------------------------------------------------------------------------
function ProjectsDialog() {
    const [projects, setProjects] = useState<(ProjectRecord & { diagramCount: number })[] | null>(null);
    const current = useAppStore(s => s.project);
    const reload = () => listProjects().then(setProjects);
    useEffect(() => { void reload(); }, []);
    const s = useAppStore.getState();
    const fmt = (t: number) => new Date(t).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' });
    return (
        <Modal title="Проєкти" onClose={current ? close : undefined} wide
            footer={<>
                <button className="btn" onClick={() => void cmd.openProjectFromFile()}><Icon name="import" /> Відкрити з файлу…</button>
                <div className="spacer" />
                <button className="btn btn-primary" onClick={() => s.openDialog({ type: 'newProject' })}><Icon name="plus" /> Новий проєкт</button>
            </>}>
            {!current && <p className="lead">Вітаємо в UML Studio! Відкрийте збережений проєкт або створіть новий.</p>}
            {projects === null ? <p className="muted">Завантаження…</p> : projects.length === 0 ? (
                <div className="empty-state">
                    <p>Збережених проєктів ще немає.</p>
                    <button className="btn btn-primary" onClick={() => void s.createProject('Демонстраційний проєкт', true)}>Створити демонстраційний проєкт</button>
                </div>
            ) : (
                <table className="project-table">
                    <thead><tr><th>Назва</th><th>Діаграм</th><th>Змінено</th><th /></tr></thead>
                    <tbody>
                        {projects.map(p => (
                            <tr key={p.id} className={p.id === current?.id ? 'current' : ''} onDoubleClick={() => void s.openProject(p.id)}>
                                <td><Icon name="project" /> {p.name}</td>
                                <td>{p.diagramCount}</td>
                                <td>{fmt(p.updatedAt)}</td>
                                <td className="row-actions">
                                    <button className="btn btn-small" onClick={() => void s.openProject(p.id)}>Відкрити</button>
                                    <button className="icon-btn" title="Видалити проєкт" onClick={() => s.openDialog({ type: 'confirmDeleteProject', id: p.id, name: p.name })}><Icon name="trash" size={14} /></button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </Modal>
    );
}

function NewProjectDialog() {
    const [name, setName] = useState('Новий проєкт');
    const [demo, setDemo] = useState(false);
    const s = useAppStore.getState();
    const submit = () => { if (name.trim()) void s.createProject(name.trim(), demo); };
    return (
        <Modal title="Новий проєкт" onClose={() => s.openDialog(s.project ? null : { type: 'projects' })}
            footer={<>
                <div className="spacer" />
                <button className="btn" onClick={() => s.openDialog(s.project ? null : { type: 'projects' })}>Скасувати</button>
                <button className="btn btn-primary" disabled={!name.trim()} onClick={submit}>Створити</button>
            </>}>
            <label className="field">
                <span>Назва проєкту</span>
                <input autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} maxLength={100} />
            </label>
            <label className="checkbox">
                <input type="checkbox" checked={demo} onChange={e => setDemo(e.target.checked)} />
                Додати приклади діаграм усіх чотирьох типів
            </label>
        </Modal>
    );
}

function NewDiagramDialog({ initialKind }: { initialKind?: DiagramKind }) {
    const [kind, setKind] = useState<DiagramKind>(initialKind ?? 'classDiagram');
    const [name, setName] = useState('');
    const s = useAppStore.getState();
    const title = DIAGRAM_KINDS.find(k => k.kind === kind)!.title;
    const submit = () => void s.createDiagram(kind, name.trim() || title);
    const descriptions: Record<DiagramKind, string> = {
        classDiagram: 'Класи, інтерфейси, переліки та зв\'язки між ними',
        useCaseDiagram: 'Актори, варіанти використання, межа системи',
        sequenceDiagram: 'Учасники взаємодії та обмін повідомленнями',
        activityDiagram: 'Дії, рішення, паралельні потоки керування',
    };
    return (
        <Modal title="Нова діаграма" onClose={close}
            footer={<>
                <div className="spacer" />
                <button className="btn" onClick={close}>Скасувати</button>
                <button className="btn btn-primary" onClick={submit}>Створити</button>
            </>}>
            <div className="kind-grid">
                {DIAGRAM_KINDS.map(k => (
                    <button key={k.kind} className={`kind-card${kind === k.kind ? ' selected' : ''}`} onClick={() => setKind(k.kind)} onDoubleClick={submit}>
                        <Icon name={k.kind} size={28} />
                        <strong>{k.title}</strong>
                        <small>{descriptions[k.kind]}</small>
                    </button>
                ))}
            </div>
            <label className="field">
                <span>Назва діаграми</span>
                <input autoFocus value={name} placeholder={title} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} maxLength={100} />
            </label>
        </Modal>
    );
}

function RenameDialog({ title, initial, onSubmit }: { title: string; initial: string; onSubmit: (name: string) => void }) {
    const [name, setName] = useState(initial);
    const submit = () => { if (name.trim()) onSubmit(name.trim()); };
    return (
        <Modal title={title} onClose={close}
            footer={<>
                <div className="spacer" />
                <button className="btn" onClick={close}>Скасувати</button>
                <button className="btn btn-primary" disabled={!name.trim()} onClick={submit}>Зберегти</button>
            </>}>
            <label className="field">
                <span>Нова назва</span>
                <input autoFocus value={name} onFocus={e => e.target.select()} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} maxLength={100} />
            </label>
        </Modal>
    );
}

function ConfirmDialog({ title, text, action, onConfirm, onCancel = close }: { title: string; text: ReactNode; action: string; onConfirm: () => void; onCancel?: () => void }) {
    return (
        <Modal title={title} onClose={onCancel}
            footer={<>
                <div className="spacer" />
                <button className="btn" onClick={onCancel}>Скасувати</button>
                <button className="btn btn-danger" autoFocus onClick={onConfirm}>{action}</button>
            </>}>
            <p>{text}</p>
        </Modal>
    );
}

function SettingsDialog() {
    const project = useAppStore(s => s.project)!;
    const [settings, setSettings] = useState(project.settings);
    const s = useAppStore.getState();
    return (
        <Modal title="Налаштування проєкту" onClose={close}
            footer={<>
                <div className="spacer" />
                <button className="btn" onClick={close}>Скасувати</button>
                <button className="btn btn-primary" onClick={() => { void s.updateSettings(settings); close(); s.toast('success', 'Налаштування збережено.'); }}>Зберегти</button>
            </>}>
            <label className="field">
                <span>Розмір шрифту редактора: {settings.editorFontSize} px</span>
                <input type="range" min={11} max={22} value={settings.editorFontSize} onChange={e => setSettings({ ...settings, editorFontSize: Number(e.target.value) })} />
            </label>
            <label className="field">
                <span>Масштаб PNG-експорту за замовчуванням</span>
                <select value={settings.exportScale} onChange={e => setSettings({ ...settings, exportScale: Number(e.target.value) })}>
                    {[1, 2, 3, 4].map(v => <option key={v} value={v}>{v}× ({v * 96} DPI)</option>)}
                </select>
            </label>
            <label className="checkbox">
                <input type="checkbox" checked={settings.exportTransparent} onChange={e => setSettings({ ...settings, exportTransparent: e.target.checked })} />
                Прозорий фон експортованих зображень за замовчуванням
            </label>
        </Modal>
    );
}

function AboutDialog() {
    return (
        <Modal title="Про програму" onClose={close} footer={<><div className="spacer" /><button className="btn btn-primary" onClick={close}>Закрити</button></>}>
            <div className="about">
                <img className="about-logo" src="./icon.svg" alt="" />
                <div>
                    <h3>UML Studio 1.0</h3>
                    <p>Програмне забезпечення для конструювання UML-діаграм на основі текстового опису (підхід «Docs-as-Code»).</p>
                    <p className="muted">Підтримувані діаграми: класів, варіантів використання, послідовності, діяльності. Парсер — Langium (Chevrotain), компонування — ELK (elkjs), редактор — Monaco Editor, сховище — IndexedDB (Dexie.js).</p>
                    <p className="muted">Курсова робота з дисципліни «Компоненти програмної інженерії», КПІ ім. Ігоря Сікорського, 2026.</p>
                </div>
            </div>
        </Modal>
    );
}

export function Dialogs() {
    const dialog = useAppStore(s => s.dialog);
    const project = useAppStore(s => s.project);
    const diagrams = useAppStore(s => s.diagrams);
    const s = useAppStore.getState();
    if (!dialog) return null;
    switch (dialog.type) {
        case 'projects': return <ProjectsDialog />;
        case 'newProject': return <NewProjectDialog />;
        case 'newDiagram': return <NewDiagramDialog initialKind={dialog.kind} />;
        case 'renameDiagram': {
            const d = diagrams.find(x => x.id === dialog.id);
            return d ? <RenameDialog title="Перейменувати діаграму" initial={d.name} onSubmit={n => void s.renameDiagram(d.id, n)} /> : null;
        }
        case 'renameProject':
            return project ? <RenameDialog title="Перейменувати проєкт" initial={project.name} onSubmit={n => { void s.renameProject(n); close(); }} /> : null;
        case 'confirmDeleteDiagram': {
            const d = diagrams.find(x => x.id === dialog.id);
            return d ? <ConfirmDialog title="Видалити діаграму" action="Видалити"
                text={<>Діаграму «<b>{d.name}</b>» і її текстовий опис буде видалено з проєкту. Цю дію не можна скасувати.</>}
                onConfirm={() => void s.deleteDiagram(d.id)} /> : null;
        }
        case 'confirmDeleteProject':
            return <ConfirmDialog title="Видалити проєкт" action="Видалити"
                text={<>Проєкт «<b>{dialog.name}</b>» з усіма діаграмами буде видалено з локального сховища. Цю дію не можна скасувати.</>}
                onCancel={() => s.openDialog({ type: 'projects' })}
                onConfirm={async () => { await s.deleteProject(dialog.id); s.openDialog({ type: 'projects' }); }} />;
        case 'export': return <ExportDialog />;
        case 'settings': return project ? <SettingsDialog /> : null;
        case 'help': return <Modal title="Довідка з мови опису діаграм" onClose={close} wide className="help-modal"><HelpContent /></Modal>;
        case 'about': return <AboutDialog />;
    }
}
