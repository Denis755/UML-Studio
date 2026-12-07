/**
 * Search Engine: пошук UML-елементів у всіх діаграмах проєкту
 * за назвою, типом або властивостями з підтримкою нечіткого збігу.
 */
import type { NodeKind, SourceRange, UmlModel } from '../model/uml-model';

export interface SearchItem {
    diagramId: string;
    diagramName: string;
    elementId: string;
    kind: NodeKind | 'relationship';
    name: string;
    /** Текст, за яким знайдено збіг (назва, підпис, атрибут, операція). */
    matchedText: string;
    matchedField: 'name' | 'label' | 'attribute' | 'operation' | 'relationship';
    range: SourceRange;
    score: number;
}

export type SearchFilter = 'all' | 'class' | 'interface' | 'enum' | 'actor' | 'usecase' | 'participant' | 'activity' | 'relationship';

export const KIND_NAMES: Record<string, string> = {
    class: 'Клас', interface: 'Інтерфейс', enum: 'Перелік', package: 'Пакет', actor: 'Актор', usecase: 'Варіант використання',
    system: 'Межа системи', participant: 'Учасник', object: 'Об\'єкт', database: 'База даних', start: 'Початковий вузол',
    end: 'Кінцевий вузол', action: 'Дія', decision: 'Рішення', merge: 'Злиття', fork: 'Розгалуження', join: 'Синхронізація',
    relationship: 'Зв\'язок',
};

const FIELD_WEIGHT = { name: 1, label: 0.95, attribute: 0.7, operation: 0.7, relationship: 0.6 } as const;

/**
 * Оцінка схожості рядка із запитом (0 — немає збігу, 1 — точний збіг):
 * точний збіг > префікс > підрядок > підпослідовність символів > відстань Левенштейна ≤ 2.
 */
export function fuzzyScore(query: string, text: string): number {
    const q = query.toLowerCase().trim();
    const t = text.toLowerCase();
    if (!q) return 0;
    if (t === q) return 1;
    if (t.startsWith(q)) return 0.9;
    const idx = t.indexOf(q);
    if (idx >= 0) return 0.8 - Math.min(idx, 20) * 0.005;
    // Підпослідовність: усі символи запиту зустрічаються в тексті в тому ж порядку
    let qi = 0, gaps = 0, last = -1;
    for (let i = 0; i < t.length && qi < q.length; i++) {
        if (t[i] === q[qi]) {
            if (last >= 0 && i - last > 1) gaps++;
            last = i;
            qi++;
        }
    }
    if (qi === q.length) return Math.max(0.3, 0.6 - gaps * 0.05);
    // Помилки друку: порівнюємо запит з кожним словом тексту
    if (q.length >= 4) {
        const words = t.split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
        const best = Math.min(...words.map(w => levenshtein(q, w)), Infinity);
        if (best <= (q.length >= 7 ? 2 : 1)) return 0.4 - best * 0.1;
    }
    return 0;
}

export function levenshtein(a: string, b: string): number {
    if (Math.abs(a.length - b.length) > 3) return 99;
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let diag = prev[0];
        prev[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const tmp = prev[j];
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            diag = tmp;
        }
    }
    return prev[b.length];
}

function matchesFilter(kind: NodeKind | 'relationship', filter: SearchFilter): boolean {
    if (filter === 'all') return true;
    if (filter === 'participant') return kind === 'participant' || kind === 'object' || kind === 'database';
    if (filter === 'activity') return ['start', 'end', 'action', 'decision', 'merge', 'fork', 'join'].includes(kind);
    return kind === filter;
}

/** Виконує пошук у моделях діаграм проєкту. */
export function search(
    query: string,
    diagrams: { id: string; name: string; model: UmlModel | undefined }[],
    filter: SearchFilter = 'all',
    limit = 100,
): SearchItem[] {
    const results: SearchItem[] = [];
    const q = query.trim();
    for (const d of diagrams) {
        if (!d.model) continue;
        for (const node of d.model.nodes) {
            if (node.kind === 'system' && !node.label) continue;
            if (!matchesFilter(node.kind, filter)) continue;
            const candidates: { text: string; field: SearchItem['matchedField']; range: SourceRange }[] = [
                { text: node.name, field: 'name', range: node.range },
            ];
            if (node.label) candidates.push({ text: node.label, field: 'label', range: node.range });
            for (const a of node.attributes) candidates.push({ text: a.text, field: 'attribute', range: a.range });
            for (const o of node.operations) candidates.push({ text: o.text, field: 'operation', range: o.range });
            // Пошук за типом: запит «клас», «актор» тощо
            const kindName = KIND_NAMES[node.kind] ?? '';
            let best: SearchItem | undefined;
            for (const c of candidates) {
                const score = q ? fuzzyScore(q, c.text) * FIELD_WEIGHT[c.field] : 0.5;
                if (score > 0 && (!best || score > best.score)) {
                    best = { diagramId: d.id, diagramName: d.name, elementId: node.id, kind: node.kind, name: node.label ?? node.name, matchedText: c.text, matchedField: c.field, range: c.range, score };
                }
            }
            if (!best && q && fuzzyScore(q, kindName) >= 0.8) {
                best = { diagramId: d.id, diagramName: d.name, elementId: node.id, kind: node.kind, name: node.label ?? node.name, matchedText: kindName, matchedField: 'name', range: node.range, score: 0.5 };
            }
            if (best) results.push(best);
        }
        if (filter === 'all' || filter === 'relationship') {
            for (const edge of d.model.edges) {
                const text = edge.label ? `${edge.source} → ${edge.target} : ${edge.label}` : `${edge.source} → ${edge.target}`;
                const score = q ? fuzzyScore(q, edge.label ?? '') * FIELD_WEIGHT.relationship : filter === 'relationship' ? 0.4 : 0;
                if (score > 0) {
                    results.push({ diagramId: d.id, diagramName: d.name, elementId: edge.id, kind: 'relationship', name: text, matchedText: edge.label ?? text, matchedField: 'relationship', range: edge.range, score });
                }
            }
        }
    }
    return results.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit);
}
