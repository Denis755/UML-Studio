/** Головне меню та панель інструментів. */
import { useEffect, useRef, useState } from 'react';
import * as cmd from '../app/commands';
import { DIAGRAM_KINDS } from '../model/uml-model';
import { useAppStore } from '../store/app-store';
import { Icon } from './Icon';

interface MenuItem {
    label?: string;
    shortcut?: string;
    action?: () => void;
    disabled?: boolean;
    separator?: boolean;
}

export function MenuBar() {
    const [open, setOpen] = useState<string | null>(null);
    const ref = useRef<HTMLDivElement>(null);
    const project = useAppStore(s => s.project);
    const activeId = useAppStore(s => s.activeId);
    const s = useAppStore.getState();
    const noProject = !project;
    const noDiagram = !activeId;

    useEffect(() => {
        const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
        window.addEventListener('mousedown', close);
        return () => window.removeEventListener('mousedown', close);
    }, []);

    const menus: Record<string, MenuItem[]> = {
        'Файл': [
            { label: 'Новий проєкт…', action: () => s.openDialog({ type: 'newProject' }) },
            { label: 'Відкрити проєкт…', action: () => s.openDialog({ type: 'projects' }) },
            { label: 'Відкрити проєкт із файлу…', shortcut: 'Ctrl+O', action: () => void cmd.openProjectFromFile() },
            { separator: true },
            { label: 'Зберегти проєкт у файл…', shortcut: 'Ctrl+S', action: () => void cmd.saveProjectToFile(), disabled: noProject },
            { label: 'Перейменувати проєкт…', action: () => s.openDialog({ type: 'renameProject' }), disabled: noProject },
            { separator: true },
            { label: 'Імпортувати діаграму з .uml…', action: () => void cmd.importDiagramFile(), disabled: noProject },
            { label: 'Зберегти текст діаграми у .uml…', action: () => void cmd.saveDiagramText(), disabled: noDiagram },
            { label: 'Експортувати діаграму…', shortcut: 'Ctrl+E', action: cmd.openExport, disabled: noDiagram },
            { separator: true },
            { label: 'Налаштування…', action: () => s.openDialog({ type: 'settings' }), disabled: noProject },
            { label: 'Закрити проєкт', action: () => s.closeProject(), disabled: noProject },
        ],
        'Редагування': [
            { label: 'Скасувати', shortcut: 'Ctrl+Z', action: cmd.undo, disabled: noDiagram },
            { label: 'Повторити', shortcut: 'Ctrl+Y', action: cmd.redo, disabled: noDiagram },
            { separator: true },
            { label: 'Знайти в тексті', shortcut: 'Ctrl+F', action: cmd.findInText, disabled: noDiagram },
            { label: 'Пошук елементів у проєкті', shortcut: 'Ctrl+Shift+F', action: cmd.openSearch, disabled: noProject },
            { label: 'Форматувати текст', shortcut: 'Shift+Alt+F', action: cmd.formatText, disabled: noDiagram },
        ],
        'Діаграма': [
            ...DIAGRAM_KINDS.map(k => ({ label: `Нова: ${k.title.toLowerCase()}`, action: () => s.openDialog({ type: 'newDiagram', kind: k.kind }), disabled: noProject })),
            { separator: true },
            { label: 'Перейменувати…', action: () => activeId && s.openDialog({ type: 'renameDiagram', id: activeId }), disabled: noDiagram },
            { label: 'Дублювати', action: () => activeId && void s.duplicateDiagram(activeId), disabled: noDiagram },
            { label: 'Видалити…', action: () => activeId && s.openDialog({ type: 'confirmDeleteDiagram', id: activeId }), disabled: noDiagram },
            { separator: true },
            { label: 'Вписати у вікно', shortcut: 'Ctrl+0', action: () => s.requestFit(), disabled: noDiagram },
            { label: 'Панель проблем', action: () => s.toggleProblems(), disabled: noDiagram },
        ],
        'Довідка': [
            { label: 'Довідка з мови DSL', shortcut: 'F1', action: () => s.openDialog({ type: 'help' }) },
            { label: 'Про програму', action: () => s.openDialog({ type: 'about' }) },
        ],
    };

    return (
        <div className="menubar" ref={ref}>
            <div className="app-title"><img className="logo" src="./icon.svg" alt="" /> UML Studio</div>
            {Object.entries(menus).map(([title, items]) => (
                <div key={title} className="menu">
                    <button className={`menu-title${open === title ? ' open' : ''}`}
                        onClick={() => setOpen(open === title ? null : title)}
                        onMouseEnter={() => open && setOpen(title)}>{title}</button>
                    {open === title && (
                        <div className="menu-dropdown">
                            {items.map((item, i) => item.separator ? <hr key={i} /> : (
                                <button key={i} disabled={item.disabled} onClick={() => { setOpen(null); item.action?.(); }}>
                                    <span>{item.label}</span>
                                    {item.shortcut && <span className="shortcut">{item.shortcut}</span>}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            ))}
            <div className="menubar-spacer" />
            {project && <div className="menubar-project" title="Поточний проєкт">{project.name}</div>}
        </div>
    );
}

export function Toolbar() {
    const s = useAppStore.getState();
    const activeId = useAppStore(st => st.activeId);
    const disabled = !activeId;
    const Btn = ({ icon, title, onClick, off, label }: { icon: string; title: string; onClick: () => void; off?: boolean; label?: string }) => (
        <button className="tool" title={title} onClick={onClick} disabled={off}><Icon name={icon} />{label && <span>{label}</span>}</button>
    );
    return (
        <div className="toolbar">
            <Btn icon="filePlus" title="Нова діаграма (Ctrl+N)" label="Діаграма" onClick={() => s.openDialog({ type: 'newDiagram' })} />
            <Btn icon="folder" title="Відкрити проєкт" onClick={() => s.openDialog({ type: 'projects' })} />
            <Btn icon="save" title="Зберегти проєкт у файл (Ctrl+S)" onClick={() => void cmd.saveProjectToFile()} />
            <span className="tool-sep" />
            <Btn icon="undo" title="Скасувати (Ctrl+Z)" onClick={cmd.undo} off={disabled} />
            <Btn icon="redo" title="Повторити (Ctrl+Y)" onClick={cmd.redo} off={disabled} />
            <Btn icon="format" title="Форматувати текст (Shift+Alt+F)" onClick={cmd.formatText} off={disabled} />
            <span className="tool-sep" />
            <Btn icon="fit" title="Вписати діаграму у вікно (Ctrl+0)" onClick={() => s.requestFit()} off={disabled} />
            <Btn icon="search" title="Пошук елементів (Ctrl+Shift+F)" onClick={cmd.openSearch} />
            <span className="tool-sep" />
            <Btn icon="export" title="Експорт у PNG / SVG (Ctrl+E)" label="Експорт" onClick={cmd.openExport} off={disabled} />
            <div className="menubar-spacer" />
            <Btn icon="help" title="Довідка з DSL (F1)" onClick={() => s.openDialog({ type: 'help' })} />
        </div>
    );
}
