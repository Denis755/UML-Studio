/**
 * Панель структури проєкту: дерево «проєкт → діаграми → елементи»
 * із швидким переходом між діаграмами та елементами.
 */
import { useState } from 'react';
import { DIAGRAM_KINDS, countBySeverity, type UmlNode } from '../model/uml-model';
import { KIND_NAMES } from '../search/search-engine';
import { useAppStore } from '../store/app-store';
import { Icon } from './Icon';

function elementIcon(node: UmlNode): string {
    switch (node.kind) {
        case 'class': case 'interface': case 'enum': case 'package': return 'classDiagram';
        case 'actor': return 'element';
        case 'usecase': return 'useCaseDiagram';
        default: return 'element';
    }
}

export function ProjectTree() {
    const project = useAppStore(s => s.project);
    const diagrams = useAppStore(s => s.diagrams);
    const activeId = useAppStore(s => s.activeId);
    const states = useAppStore(s => s.states);
    const selection = useAppStore(s => s.selection);
    const { setActive, openDialog, duplicateDiagram, moveDiagram, revealInEditor } = useAppStore.getState();
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

    if (!project) return null;
    const toggle = (id: string) => setExpanded(e => ({ ...e, [id]: !e[id] }));

    return (
        <div className="tree" onClick={() => setMenu(null)}>
            <div className="tree-project" onDoubleClick={() => openDialog({ type: 'renameProject' })} title="Двічі клацніть, щоб перейменувати проєкт">
                <Icon name="project" />
                <span className="tree-project-name">{project.name}</span>
                <button className="icon-btn" title="Нова діаграма (Ctrl+N)" onClick={() => openDialog({ type: 'newDiagram' })}><Icon name="plus" /></button>
            </div>
            {diagrams.length === 0 && (
                <div className="tree-empty">
                    У проєкті ще немає діаграм.
                    <button className="btn btn-primary btn-small" onClick={() => openDialog({ type: 'newDiagram' })}>Створити діаграму</button>
                </div>
            )}
            <ul className="tree-list">
                {diagrams.map(d => {
                    const st = states[d.id];
                    const counts = countBySeverity(st?.analysis?.diagnostics ?? []);
                    const nodes = (st?.analysis?.model?.nodes ?? []).filter(n => n.kind !== 'system');
                    const isOpen = expanded[d.id] ?? false;
                    const kindTitle = DIAGRAM_KINDS.find(k => k.kind === d.kind)?.title;
                    return (
                        <li key={d.id}>
                            <div className={`tree-item${d.id === activeId ? ' active' : ''}`} onClick={() => setActive(d.id)}
                                onDoubleClick={() => openDialog({ type: 'renameDiagram', id: d.id })}
                                onContextMenu={e => { e.preventDefault(); setMenu({ id: d.id, x: e.clientX, y: e.clientY }); }}
                                title={`${kindTitle}\nДвічі клацніть, щоб перейменувати`}>
                                <button className="tree-toggle" onClick={e => { e.stopPropagation(); toggle(d.id); }}>
                                    <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={12} />
                                </button>
                                <Icon name={d.kind} />
                                <span className="tree-label">{d.name}</span>
                                {counts.error > 0 && <span className="badge badge-error" title="Помилки">{counts.error}</span>}
                                {counts.error === 0 && counts.warning > 0 && <span className="badge badge-warning" title="Попередження">{counts.warning}</span>}
                                <span className="tree-actions">
                                    <button className="icon-btn" title="Перейменувати" onClick={e => { e.stopPropagation(); openDialog({ type: 'renameDiagram', id: d.id }); }}><Icon name="edit" size={14} /></button>
                                    <button className="icon-btn" title="Дублювати" onClick={e => { e.stopPropagation(); void duplicateDiagram(d.id); }}><Icon name="copy" size={14} /></button>
                                    <button className="icon-btn" title="Видалити" onClick={e => { e.stopPropagation(); openDialog({ type: 'confirmDeleteDiagram', id: d.id }); }}><Icon name="trash" size={14} /></button>
                                </span>
                            </div>
                            {isOpen && (
                                <ul className="tree-children">
                                    {nodes.length === 0 && <li className="tree-child muted">немає елементів</li>}
                                    {nodes.map(n => (
                                        <li key={n.id} className={`tree-child${selection?.diagramId === d.id && selection.elementId === n.id ? ' selected' : ''}`}
                                            onClick={() => revealInEditor(d.id, n.range, n.id)} title={KIND_NAMES[n.kind]}>
                                            <Icon name={elementIcon(n)} size={12} />
                                            <span className="tree-label">{n.label ?? n.name}</span>
                                            <span className="tree-kind">{KIND_NAMES[n.kind]}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    );
                })}
            </ul>
            {menu && (
                <div className="context-menu" style={{ left: menu.x, top: menu.y }} onClick={e => e.stopPropagation()}>
                    <button onClick={() => { setActive(menu.id); setMenu(null); }}>Відкрити</button>
                    <button onClick={() => { openDialog({ type: 'renameDiagram', id: menu.id }); setMenu(null); }}>Перейменувати…</button>
                    <button onClick={() => { void duplicateDiagram(menu.id); setMenu(null); }}>Дублювати</button>
                    <hr />
                    <button onClick={() => { void moveDiagram(menu.id, -1); setMenu(null); }}>Перемістити вгору</button>
                    <button onClick={() => { void moveDiagram(menu.id, 1); setMenu(null); }}>Перемістити вниз</button>
                    <hr />
                    <button className="danger" onClick={() => { openDialog({ type: 'confirmDeleteDiagram', id: menu.id }); setMenu(null); }}>Видалити…</button>
                </div>
            )}
        </div>
    );
}
