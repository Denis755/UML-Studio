/** Панель пошуку UML-елементів у поточному проєкті. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { KIND_NAMES, search, type SearchFilter } from '../search/search-engine';
import { useAppStore } from '../store/app-store';
import { Icon } from './Icon';

const FILTERS: { value: SearchFilter; label: string }[] = [
    { value: 'all', label: 'Усі елементи' },
    { value: 'class', label: 'Класи' },
    { value: 'interface', label: 'Інтерфейси' },
    { value: 'enum', label: 'Переліки' },
    { value: 'actor', label: 'Актори' },
    { value: 'usecase', label: 'Варіанти використання' },
    { value: 'participant', label: 'Учасники взаємодії' },
    { value: 'activity', label: 'Вузли діяльності' },
    { value: 'relationship', label: 'Зв\'язки' },
];

const FIELD_NAMES = { name: 'назва', label: 'підпис', attribute: 'атрибут', operation: 'операція', relationship: 'підпис зв\'язку' };

export function SearchPanel() {
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<SearchFilter>('all');
    const diagrams = useAppStore(s => s.diagrams);
    const states = useAppStore(s => s.states);
    const tab = useAppStore(s => s.sidebarTab);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (tab === 'search') inputRef.current?.focus();
    }, [tab]);

    const results = useMemo(() => {
        if (!query.trim() && filter === 'all') return [];
        return search(query, diagrams.map(d => ({ id: d.id, name: d.name, model: states[d.id]?.analysis?.model })), filter);
    }, [query, filter, diagrams, states]);

    return (
        <div className="search-panel">
            <div className="search-input">
                <Icon name="search" />
                <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Назва, атрибут, операція…" />
                {query && <button className="icon-btn" onClick={() => setQuery('')} title="Очистити"><Icon name="x" size={14} /></button>}
            </div>
            <select value={filter} onChange={e => setFilter(e.target.value as SearchFilter)}>
                {FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            <div className="search-summary">
                {query.trim() || filter !== 'all' ? `Знайдено: ${results.length}` : 'Введіть запит для пошуку в усіх діаграмах проєкту'}
            </div>
            <ul className="search-results">
                {results.map(r => (
                    <li key={`${r.diagramId}-${r.elementId}`} onClick={() => useAppStore.getState().revealInEditor(r.diagramId, r.range, r.elementId)}>
                        <div className="search-title">{r.name}</div>
                        <div className="search-meta">
                            <span className="tag">{KIND_NAMES[r.kind]}</span>
                            <span>{r.diagramName}</span>
                        </div>
                        {r.matchedField !== 'name' && r.matchedField !== 'label' && (
                            <div className="search-match">{FIELD_NAMES[r.matchedField]}: <code>{r.matchedText}</code></div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}
