/**
 * Контекстне автодоповнення DSL.
 *
 * За текстом перед курсором визначається, де саме знаходиться користувач
 * (заголовок, початок оператора, тіло класу, тип після «:», після стрілки тощо),
 * і пропонуються лише конструкції, допустимі в цьому місці.
 * Модуль не залежить від Monaco, тому покривається модульними тестами.
 */
import type { DiagramKind, NodeKind } from '../model/uml-model';

export type SuggestionKind = 'snippet' | 'keyword' | 'element' | 'type' | 'arrow';

export interface Suggestion {
    label: string;
    insert: string;
    detail: string;
    kind: SuggestionKind;
    /** Текст вставляється як сніпет Monaco (з полями ${1:…}). */
    snippet?: boolean;
    sortText?: string;
}

export interface CompletionResult {
    suggestions: Suggestion[];
    /** Частина вже введеного токена перед курсором, яку замінить вибраний варіант. */
    partial: string;
}

export interface KnownElement { name: string; kind: NodeKind; label?: string }

/** Вид блоку { … }, у якому знаходиться курсор. */
type BlockKind = 'classifier' | 'enum' | 'package' | 'system' | 'fragment' | 'other';

interface SnippetDef { label: string; detail: string; insert: string; kinds: DiagramKind[]; blocks: (BlockKind | 'top')[] }

const SNIPPETS: SnippetDef[] = [
    { label: 'class', detail: 'Клас', insert: 'class ${1:Name} {\n\t- ${2:field}: ${3:Type}\n\t+ ${4:operation}(): ${5:void}\n}', kinds: ['classDiagram'], blocks: ['top', 'package'] },
    { label: 'abstract class', detail: 'Абстрактний клас', insert: 'abstract class ${1:Name} {\n\t+ abstract ${2:operation}(): ${3:void}\n}', kinds: ['classDiagram'], blocks: ['top', 'package'] },
    { label: 'interface', detail: 'Інтерфейс', insert: 'interface ${1:Name} {\n\t+ ${2:operation}(): ${3:void}\n}', kinds: ['classDiagram'], blocks: ['top', 'package'] },
    { label: 'enum', detail: 'Перелік', insert: 'enum ${1:Name} { ${2:A}, ${3:B} }', kinds: ['classDiagram'], blocks: ['top', 'package'] },
    { label: 'package', detail: 'Пакет', insert: 'package ${1:name} {\n\t$0\n}', kinds: ['classDiagram'], blocks: ['top', 'package'] },
    { label: 'actor', detail: 'Актор', insert: 'actor ${1:Name} "${2:Назва}"', kinds: ['useCaseDiagram', 'sequenceDiagram'], blocks: ['top'] },
    { label: 'usecase', detail: 'Варіант використання', insert: 'usecase ${1:Name} "${2:Назва}"', kinds: ['useCaseDiagram'], blocks: ['top', 'system'] },
    { label: 'system', detail: 'Межа системи', insert: 'system "${1:Система}" {\n\t$0\n}', kinds: ['useCaseDiagram'], blocks: ['top'] },
    { label: 'participant', detail: 'Учасник взаємодії', insert: 'participant ${1:Name} "${2:Назва}"', kinds: ['sequenceDiagram'], blocks: ['top'] },
    { label: 'database', detail: 'База даних', insert: 'database ${1:DB} "${2:База даних}"', kinds: ['sequenceDiagram'], blocks: ['top'] },
    { label: 'alt', detail: 'Фрагмент alt (альтернатива)', insert: 'alt "${1:умова}" {\n\t$2\n} else "${3:інакше}" {\n\t$4\n}', kinds: ['sequenceDiagram'], blocks: ['top', 'fragment'] },
    { label: 'opt', detail: 'Фрагмент opt (необов\'язковий)', insert: 'opt "${1:умова}" {\n\t$0\n}', kinds: ['sequenceDiagram'], blocks: ['top', 'fragment'] },
    { label: 'loop', detail: 'Фрагмент loop (цикл)', insert: 'loop "${1:умова}" {\n\t$0\n}', kinds: ['sequenceDiagram'], blocks: ['top', 'fragment'] },
    { label: 'par', detail: 'Фрагмент par (паралельно)', insert: 'par {\n\t$0\n}', kinds: ['sequenceDiagram'], blocks: ['top', 'fragment'] },
    { label: 'start', detail: 'Початковий вузол', insert: 'start ${1:Begin}', kinds: ['activityDiagram'], blocks: ['top'] },
    { label: 'action', detail: 'Дія', insert: 'action ${1:Name} "${2:Опис дії}"', kinds: ['activityDiagram'], blocks: ['top'] },
    { label: 'decision', detail: 'Вузол рішення', insert: 'decision ${1:Name} "${2:Умова?}"', kinds: ['activityDiagram'], blocks: ['top'] },
    { label: 'merge', detail: 'Вузол злиття', insert: 'merge ${1:Name}', kinds: ['activityDiagram'], blocks: ['top'] },
    { label: 'fork', detail: 'Розгалуження (паралельно)', insert: 'fork ${1:Name}', kinds: ['activityDiagram'], blocks: ['top'] },
    { label: 'join', detail: 'Синхронізація', insert: 'join ${1:Name}', kinds: ['activityDiagram'], blocks: ['top'] },
    { label: 'end', detail: 'Кінцевий вузол', insert: 'end ${1:Finish}', kinds: ['activityDiagram'], blocks: ['top'] },
];

export const ARROWS: Record<DiagramKind, [string, string][]> = {
    classDiagram: [['--|>', 'узагальнення'], ['..|>', 'реалізація'], ['-->', 'спрямована асоціація'], ['--', 'асоціація'], ['..>', 'залежність'], ['*--', 'композиція'], ['o--', 'агрегація']],
    useCaseDiagram: [['--', 'асоціація'], ['-->', 'спрямована асоціація'], ['--|>', 'узагальнення'], ['..>', 'include / extend']],
    sequenceDiagram: [['->', 'синхронне повідомлення'], ['->>', 'асинхронне повідомлення'], ['-->', 'відповідь']],
    activityDiagram: [['->', 'потік керування']],
};

const DIAGRAM_KINDS = ['classDiagram', 'useCaseDiagram', 'sequenceDiagram', 'activityDiagram'];
const PRIMITIVE_TYPES = ['int', 'long', 'double', 'float', 'boolean', 'char', 'String', 'void', 'Date', 'List<>', 'Map<>'];
const ARROW_RE = /(--\|>|\.\.\|>|-->>|-->|\.\.>|->>|->|\*--|o--|--|\.\.)/;
const CLASSIFIER_KINDS: NodeKind[] = ['class', 'interface', 'enum'];

/** Замінює вміст рядків на «x» (лапки лишаються), зберігаючи довжину тексту. */
function maskStrings(text: string): string {
    return text.replace(/"(\\.|[^"\\\n])*"?|'(\\.|[^'\\\n])*'?/g,
        m => m[0] + 'x'.repeat(Math.max(0, m.length - 2)) + (m.length > 1 ? m[m.length - 1] : ''));
}

/** Видаляє коментарі та вміст рядків, зберігаючи довжину тексту (для підрахунку дужок). */
function maskCode(text: string): string {
    return maskStrings(text)
        .replace(/\/\*[\s\S]*?(\*\/|$)/g, m => m.replace(/[^\n]/g, ' '))
        .replace(/\/\/[^\n]*/g, m => ' '.repeat(m.length));
}

function classifyBlock(opener: string): BlockKind {
    const words = opener.trim().split(/\s+/);
    const first = words[0] === 'abstract' ? words[1] : words[0];
    if (first === 'class' || first === 'interface') return 'classifier';
    if (first === 'enum') return 'enum';
    if (first === 'package') return 'package';
    if (first === 'system') return 'system';
    if (['alt', 'opt', 'loop', 'par', 'else'].includes(first) || /\belse\b/.test(opener)) return 'fragment';
    return 'other';
}

/** Стек відкритих блоків перед курсором. */
function openBlocks(masked: string): BlockKind[] {
    const stack: BlockKind[] = [];
    let statementStart = 0;
    for (let i = 0; i < masked.length; i++) {
        const ch = masked[i];
        if (ch === '{') {
            stack.push(classifyBlock(masked.slice(statementStart, i)));
            statementStart = i + 1;
        } else if (ch === '}') {
            stack.pop();
            statementStart = i + 1;
        } else if (ch === '\n') {
            statementStart = i + 1;
        }
    }
    return stack;
}

export function computeCompletions(textBefore: string, diagramKind: DiagramKind, elements: KnownElement[]): CompletionResult {
    const masked = maskCode(textBefore);
    const partial = /[\w\u0400-\u04FF]*$/.exec(textBefore)?.[0] ?? '';
    const none: CompletionResult = { suggestions: [], partial };

    // Усередині рядка або коментаря — нічого не пропонуємо
    const lastLine = maskStrings(textBefore.slice(textBefore.lastIndexOf('\n') + 1));
    if ((lastLine.match(/"/g) ?? []).length % 2 === 1 || lastLine.includes('//')) return none;
    if (textBefore.lastIndexOf('/*') > textBefore.lastIndexOf('*/')) return none;

    // Заголовок: перед курсором лише пробіли й коментарі
    if (!masked.slice(0, masked.length - partial.length).trim()) {
        return {
            partial,
            suggestions: DIAGRAM_KINDS.map(k => ({ label: k, insert: k, detail: 'Тип діаграми', kind: 'keyword' as const })),
        };
    }

    const blocks = openBlocks(masked);
    const block: BlockKind | 'top' = blocks.length ? blocks[blocks.length - 1] : 'top';
    // Поточний оператор: текст від початку рядка або останньої дужки
    const statement = masked.slice(Math.max(masked.lastIndexOf('\n'), masked.lastIndexOf('{'), masked.lastIndexOf('}')) + 1);
    const before = statement.slice(0, statement.length - partial.length);

    const classifiers = elements.filter(e => CLASSIFIER_KINDS.includes(e.kind));
    const typeSuggestions = (): Suggestion[] => [
        ...classifiers.map(e => ({ label: e.name, insert: e.name, detail: e.kind === 'interface' ? 'інтерфейс' : e.kind === 'enum' ? 'перелік' : 'клас', kind: 'type' as const, sortText: `0${e.name}` })),
        ...PRIMITIVE_TYPES.map(t => ({ label: t, insert: t, detail: 'тип', kind: 'type' as const, sortText: `1${t}` })),
    ];

    // ---- Тіло класу або інтерфейсу: лише члени класу ----
    if (block === 'classifier') {
        const memberLine = statement.slice(Math.max(statement.lastIndexOf(','), -1) + 1);
        const beforeMember = memberLine.slice(0, memberLine.length - partial.length);
        if (/:\s*[\w<>,\[\] ]*$/.test(beforeMember) || /<\s*$/.test(beforeMember)) {
            return { partial, suggestions: typeSuggestions() };
        }
        if ((beforeMember.match(/\(/g) ?? []).length > (beforeMember.match(/\)/g) ?? []).length) return none;
        if (/^\s*([+\-#~]\s*)?((static|abstract)\s+)*$/.test(beforeMember)) {
            const hasVisibility = /[+\-#~]/.test(beforeMember);
            const prefix = hasVisibility ? '' : '- ';
            const opPrefix = hasVisibility ? '' : '+ ';
            const suggestions: Suggestion[] = [
                { label: 'атрибут', insert: `${prefix}\${1:name}: \${2:Type}`, detail: 'name: Type', kind: 'snippet', snippet: true, sortText: '0a' },
                { label: 'операція', insert: `${opPrefix}\${1:name}(\${2}): \${3:void}`, detail: 'name(params): Type', kind: 'snippet', snippet: true, sortText: '0b' },
            ];
            if (!/static/.test(beforeMember)) suggestions.push({ label: 'static', insert: 'static ', detail: 'статичний член', kind: 'keyword', sortText: '1a' });
            if (!/abstract/.test(beforeMember)) suggestions.push({ label: 'abstract', insert: 'abstract ', detail: 'абстрактна операція', kind: 'keyword', sortText: '1b' });
            // Якщо вже вводиться слово — це ім'я члена; пропонуємо лише модифікатор, з якого воно може починатися
            if (partial) return { partial, suggestions: suggestions.filter(s => s.kind === 'keyword' && s.label.startsWith(partial)) };
            return { partial, suggestions };
        }
        return none;
    }
    // Літерали переліку довільні
    if (block === 'enum' || block === 'other') return none;

    const tokens = before.trim().split(/\s+/).filter(Boolean);

    // ---- Оголошення класу: extends / implements ----
    const declMatch = /^(abstract\s+)?(class|interface|enum)\s+\w+/.exec(before.trim());
    if (declMatch) {
        if (/\bextends\s+(\w+\s*,\s*)*$/.test(before)) {
            const wanted = declMatch[2] === 'interface' ? 'interface' : 'class';
            return { partial, suggestions: classifiers.filter(e => e.kind === wanted).map(e => ({ label: e.name, insert: e.name, detail: wanted === 'interface' ? 'інтерфейс' : 'клас', kind: 'element' as const })) };
        }
        if (/\bimplements\s+(\w+\s*,\s*)*$/.test(before)) {
            return { partial, suggestions: classifiers.filter(e => e.kind === 'interface').map(e => ({ label: e.name, insert: e.name, detail: 'інтерфейс', kind: 'element' as const })) };
        }
        if (/\s$/.test(before) && declMatch[2] !== 'enum') {
            const s: Suggestion[] = [];
            if (!/\bextends\b/.test(before) && !/\bimplements\b/.test(before)) s.push({ label: 'extends', insert: 'extends ', detail: 'наслідування', kind: 'keyword' });
            if (declMatch[2] === 'class' && !/\bimplements\b/.test(before)) s.push({ label: 'implements', insert: 'implements ', detail: 'реалізація інтерфейсів', kind: 'keyword' });
            return { partial, suggestions: s };
        }
        return none;
    }
    // Інші оголошення (actor X "…", action X …) — ім'я та підпис користувач вводить сам
    if (tokens.length && /^(actor|usecase|participant|object|database|start|end|action|decision|merge|fork|join|package|system|alt|opt|loop|par|else)$/.test(tokens[0])) return none;

    const names = elements.filter(e => e.kind !== 'system');
    const nameSuggestions = (): Suggestion[] => names.map(e => ({
        label: e.name, insert: e.name, detail: e.label ?? e.kind, kind: 'element' as const, sortText: `0${e.name}`,
    }));

    // ---- Початок оператора: оголошення або ім'я елемента (початок зв'язку) ----
    if (tokens.length === 0) {
        const snippets = SNIPPETS.filter(s => s.kinds.includes(diagramKind) && s.blocks.includes(block)).map(s => ({
            label: s.label, insert: s.insert, detail: s.detail, kind: 'snippet' as const, snippet: true, sortText: `1${s.label}`,
        }));
        return { partial, suggestions: [...snippets, ...nameSuggestions()] };
    }

    // ---- Зв'язок: Джерело ["кратність"] стрілка ["кратність"] Ціль [: підпис] ----
    const knownName = (n: string) => names.some(e => e.name === n);
    // Після імені елемента (і, можливо, кратності) — стрілки; частково введену стрілку теж замінюємо
    const arrowPartial = /[-.*o|>]*$/.exec(textBefore)?.[0] ?? '';
    const beforeArrow = before.slice(0, before.length - (partial ? 0 : arrowPartial.length));
    if (/^[\w\u0400-\u04FF]+\s+("[^"]*"\s+)?$/.test(beforeArrow.trimStart()) && knownName(beforeArrow.trim().split(/\s+/)[0])) {
        return {
            partial: partial || arrowPartial,
            suggestions: ARROWS[diagramKind].map(([a, title]) => ({ label: a, insert: `${a} `, detail: title, kind: 'arrow' as const, sortText: ` ${a}` })),
        };
    }
    // Після стрілки — імена елементів (ціль зв'язку)
    const afterArrow = new RegExp(`^[\\w\\u0400-\\u04FF]+\\s+("[^"]*"\\s+)?${ARROW_RE.source}\\s+("[^"]*"\\s+)?$`);
    if (afterArrow.test(before.trimStart())) return { partial, suggestions: nameSuggestions() };
    // Після «:» у зв'язку «..>» діаграми варіантів використання — include / extend
    if (diagramKind === 'useCaseDiagram' && /\.\.>\s*\S+\s*:\s*$/.test(before)) {
        return {
            partial,
            suggestions: [
                { label: 'include', insert: 'include', detail: 'включення', kind: 'keyword' },
                { label: 'extend', insert: 'extend', detail: 'розширення', kind: 'keyword' },
            ],
        };
    }
    return none;
}
