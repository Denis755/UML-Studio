/**
 * Налаштування Monaco Editor для мови UML DSL: реєстрація мови,
 * підсвічування синтаксису (Monarch-граматика, згенерована Langium),
 * тема оформлення та автодоповнення.
 */
import type * as MonacoApi from 'monaco-editor';
import * as monacoCore from './monaco-core';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import monarch from '../language/syntax/monarch';
import { useAppStore } from '../store/app-store';
import { editorBridge } from './editor-bridge';
import type { DiagramKind } from '../model/uml-model';

const monaco = monacoCore as unknown as typeof MonacoApi;

declare global {
    interface Window { MonacoEnvironment?: MonacoApi.Environment }
}

self.MonacoEnvironment = {
    getWorker: () => new EditorWorker(),
};

export const LANGUAGE_ID = 'uml-dsl';

interface SnippetDef { label: string; detail: string; insert: string; kinds: DiagramKind[] }

const SNIPPETS: SnippetDef[] = [
    { label: 'class', detail: 'Клас', insert: 'class ${1:Name} {\n\t- ${2:field}: ${3:Type}\n\t+ ${4:operation}(): ${5:void}\n}', kinds: ['classDiagram'] },
    { label: 'abstract class', detail: 'Абстрактний клас', insert: 'abstract class ${1:Name} {\n\t+ abstract ${2:operation}(): ${3:void}\n}', kinds: ['classDiagram'] },
    { label: 'interface', detail: 'Інтерфейс', insert: 'interface ${1:Name} {\n\t+ ${2:operation}(): ${3:void}\n}', kinds: ['classDiagram'] },
    { label: 'enum', detail: 'Перелік', insert: 'enum ${1:Name} { ${2:A}, ${3:B} }', kinds: ['classDiagram'] },
    { label: 'package', detail: 'Пакет', insert: 'package ${1:name} {\n\t$0\n}', kinds: ['classDiagram'] },
    { label: 'actor', detail: 'Актор', insert: 'actor ${1:Name} "${2:Назва}"', kinds: ['useCaseDiagram', 'sequenceDiagram'] },
    { label: 'usecase', detail: 'Варіант використання', insert: 'usecase ${1:Name} "${2:Назва}"', kinds: ['useCaseDiagram'] },
    { label: 'system', detail: 'Межа системи', insert: 'system "${1:Система}" {\n\t$0\n}', kinds: ['useCaseDiagram'] },
    { label: 'include', detail: 'Включення варіанта використання', insert: '${1:Base} ..> ${2:Included} : include', kinds: ['useCaseDiagram'] },
    { label: 'extend', detail: 'Розширення варіанта використання', insert: '${1:Extension} ..> ${2:Base} : extend', kinds: ['useCaseDiagram'] },
    { label: 'participant', detail: 'Учасник взаємодії', insert: 'participant ${1:Name} "${2:Назва}"', kinds: ['sequenceDiagram'] },
    { label: 'database', detail: 'База даних', insert: 'database ${1:DB} "${2:База даних}"', kinds: ['sequenceDiagram'] },
    { label: 'alt', detail: 'Фрагмент alt (альтернатива)', insert: 'alt "${1:умова}" {\n\t$2\n} else "${3:інакше}" {\n\t$4\n}', kinds: ['sequenceDiagram'] },
    { label: 'opt', detail: 'Фрагмент opt (необов\'язковий)', insert: 'opt "${1:умова}" {\n\t$0\n}', kinds: ['sequenceDiagram'] },
    { label: 'loop', detail: 'Фрагмент loop (цикл)', insert: 'loop "${1:умова}" {\n\t$0\n}', kinds: ['sequenceDiagram'] },
    { label: 'start', detail: 'Початковий вузол', insert: 'start ${1:Begin}', kinds: ['activityDiagram'] },
    { label: 'action', detail: 'Дія', insert: 'action ${1:Name} "${2:Опис дії}"', kinds: ['activityDiagram'] },
    { label: 'decision', detail: 'Вузол рішення', insert: 'decision ${1:Name} "${2:Умова?}"', kinds: ['activityDiagram'] },
    { label: 'merge', detail: 'Вузол злиття', insert: 'merge ${1:Name}', kinds: ['activityDiagram'] },
    { label: 'fork', detail: 'Розгалуження (паралельно)', insert: 'fork ${1:Name}', kinds: ['activityDiagram'] },
    { label: 'join', detail: 'Синхронізація', insert: 'join ${1:Name}', kinds: ['activityDiagram'] },
    { label: 'end', detail: 'Кінцевий вузол', insert: 'end ${1:Finish}', kinds: ['activityDiagram'] },
];

const ARROWS: Record<DiagramKind, [string, string][]> = {
    classDiagram: [['--|>', 'узагальнення'], ['..|>', 'реалізація'], ['-->', 'спрямована асоціація'], ['--', 'асоціація'], ['..>', 'залежність'], ['*--', 'композиція'], ['o--', 'агрегація']],
    useCaseDiagram: [['--', 'асоціація'], ['-->', 'спрямована асоціація'], ['--|>', 'узагальнення'], ['..>', 'include / extend']],
    sequenceDiagram: [['->', 'синхронне повідомлення'], ['->>', 'асинхронне повідомлення'], ['-->', 'відповідь']],
    activityDiagram: [['->', 'потік керування']],
};

let initialized = false;

export function setupMonaco(): typeof MonacoApi {
    if (initialized) return monaco;
    initialized = true;

    monaco.languages.register({ id: LANGUAGE_ID, extensions: ['.uml'], aliases: ['UML DSL'] });
    monaco.languages.setMonarchTokensProvider(LANGUAGE_ID, monarch as MonacoApi.languages.IMonarchLanguage);
    monaco.languages.setLanguageConfiguration(LANGUAGE_ID, {
        comments: { lineComment: '//', blockComment: ['/*', '*/'] },
        brackets: [['{', '}'], ['(', ')'], ['[', ']']],
        autoClosingPairs: [
            { open: '{', close: '}' }, { open: '(', close: ')' }, { open: '[', close: ']' },
            { open: '"', close: '"', notIn: ['string'] },
        ],
        surroundingPairs: [{ open: '"', close: '"' }, { open: '{', close: '}' }, { open: '(', close: ')' }],
        indentationRules: { increaseIndentPattern: /\{\s*$/, decreaseIndentPattern: /^\s*\}/ },
    });

    monaco.editor.defineTheme('uml-light', {
        base: 'vs',
        inherit: true,
        rules: [
            { token: 'keyword', foreground: '7c3aed', fontStyle: 'bold' },
            { token: 'string', foreground: 'b45309' },
            { token: 'number', foreground: '0f766e' },
            { token: 'comment', foreground: '6b7280', fontStyle: 'italic' },
            { token: 'operator', foreground: '2563eb', fontStyle: 'bold' },
            { token: 'ID', foreground: '111827' },
        ],
        colors: {
            'editor.background': '#ffffff',
            'editorLineNumber.foreground': '#9ca3af',
            'editor.lineHighlightBackground': '#f5f7fb',
        },
    });

    monaco.languages.registerCompletionItemProvider(LANGUAGE_ID, {
        triggerCharacters: [' ', '>'],
        provideCompletionItems(model, position) {
            const word = model.getWordUntilPosition(position);
            const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
            const diagramId = editorBridge.diagramIdOf(model);
            const state = useAppStore.getState();
            const diagram = state.diagrams.find(d => d.id === diagramId);
            const kind = diagram?.kind ?? 'classDiagram';
            const suggestions: MonacoApi.languages.CompletionItem[] = [];

            if (position.lineNumber === 1) {
                for (const k of ['classDiagram', 'useCaseDiagram', 'sequenceDiagram', 'activityDiagram']) {
                    suggestions.push({ label: k, kind: monaco.languages.CompletionItemKind.Keyword, insertText: k, range, detail: 'Тип діаграми' });
                }
            }
            for (const s of SNIPPETS.filter(s => s.kinds.includes(kind))) {
                suggestions.push({
                    label: s.label, kind: monaco.languages.CompletionItemKind.Snippet, detail: s.detail,
                    insertText: s.insert, insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, range,
                });
            }
            const model_ = diagramId ? state.states[diagramId]?.analysis?.model : undefined;
            for (const node of model_?.nodes ?? []) {
                if (node.kind === 'system') continue;
                suggestions.push({
                    label: node.name, kind: monaco.languages.CompletionItemKind.Class, insertText: node.name, range,
                    detail: node.label ? `${node.label}` : node.kind, sortText: `0${node.name}`,
                });
            }
            const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
            if (/^\s*\w+\s*("[^"]*"\s*)?$/.test(line) && model_?.nodes.some(n => line.trim().startsWith(n.name))) {
                for (const [arrow, title] of ARROWS[kind]) {
                    suggestions.push({ label: arrow, kind: monaco.languages.CompletionItemKind.Operator, insertText: arrow, range, detail: title, sortText: ` ${arrow}` });
                }
            }
            return { suggestions };
        },
    });

    // Форматування: вирівнювання відступів за фігурними дужками
    monaco.languages.registerDocumentFormattingEditProvider(LANGUAGE_ID, {
        provideDocumentFormattingEdits(model) {
            const lines = model.getLinesContent();
            let depth = 0;
            const result = lines.map(raw => {
                const line = raw.trim();
                if (line.startsWith('}')) depth = Math.max(0, depth - 1);
                const out = line ? '    '.repeat(depth) + line : '';
                const opens = (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length + (line.startsWith('}') ? 1 : 0);
                depth = Math.max(0, depth + opens);
                return out;
            });
            return [{ range: model.getFullModelRange(), text: result.join('\n') }];
        },
    });

    return monaco;
}
