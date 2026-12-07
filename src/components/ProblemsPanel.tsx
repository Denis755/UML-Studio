/** Панель проблем: синтаксичні й семантичні помилки, попередження та інформаційні повідомлення. */
import { countBySeverity } from '../model/uml-model';
import { useAppStore } from '../store/app-store';
import { Icon } from './Icon';

export function ProblemsPanel() {
    const activeId = useAppStore(s => s.activeId);
    const analysis = useAppStore(s => (s.activeId ? s.states[s.activeId]?.analysis : undefined));
    const open = useAppStore(s => s.problemsOpen);
    const diagnostics = analysis?.diagnostics ?? [];
    const counts = countBySeverity(diagnostics);

    return (
        <div className={`problems${open ? ' open' : ''}`}>
            <div className="problems-header" onClick={() => useAppStore.getState().toggleProblems()}>
                <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} />
                <span className="problems-title">Проблеми</span>
                <span className="count count-error"><Icon name="error" size={13} /> {counts.error}</span>
                <span className="count count-warning"><Icon name="warning" size={13} /> {counts.warning}</span>
                <span className="count count-info"><Icon name="info" size={13} /> {counts.info}</span>
                {diagnostics.length === 0 && analysis && <span className="problems-ok"><Icon name="check" size={13} /> Помилок не виявлено</span>}
            </div>
            {open && (
                <ul className="problems-list">
                    {diagnostics.map((d, i) => (
                        <li key={i} className={`problem problem-${d.severity}`}
                            onClick={() => activeId && useAppStore.getState().revealInEditor(activeId, d.range)}>
                            <Icon name={d.severity} size={14} />
                            <div className="problem-body">
                                <div className="problem-message">{d.message}</div>
                                <div className="problem-meta">
                                    {d.source === 'syntax' ? 'Синтаксична помилка' : 'Семантика'}{d.code && d.source === 'semantic' ? ` · ${d.code}` : ''}
                                    {' · '}рядок {d.range.startLine}, позиція {d.range.startColumn}
                                </div>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
