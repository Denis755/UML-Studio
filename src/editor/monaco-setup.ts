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
import { computeCompletions, type SuggestionKind } from './completion';

const monaco = monacoCore as unknown as typeof MonacoApi;

declare global {
    interface Window { MonacoEnvironment?: MonacoApi.Environment }
}

self.MonacoEnvironment = {
    getWorker: () => new EditorWorker(),
};

export const LANGUAGE_ID = 'uml-dsl';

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

    // Контекстне автодоповнення (логіка визначення контексту — у completion.ts)
    const ITEM_KINDS: Record<SuggestionKind, MonacoApi.languages.CompletionItemKind> = {
        snippet: monaco.languages.CompletionItemKind.Snippet,
        keyword: monaco.languages.CompletionItemKind.Keyword,
        element: monaco.languages.CompletionItemKind.Class,
        type: monaco.languages.CompletionItemKind.TypeParameter,
        arrow: monaco.languages.CompletionItemKind.Operator,
    };
    monaco.languages.registerCompletionItemProvider(LANGUAGE_ID, {
        triggerCharacters: [' ', ':', '-', '.', '>'],
        provideCompletionItems(model, position) {
            const diagramId = editorBridge.diagramIdOf(model);
            const state = useAppStore.getState();
            const kind = state.diagrams.find(d => d.id === diagramId)?.kind ?? 'classDiagram';
            const umlModel = diagramId ? state.states[diagramId]?.analysis?.model : undefined;
            const textBefore = model.getValueInRange({ startLineNumber: 1, startColumn: 1, endLineNumber: position.lineNumber, endColumn: position.column });
            const { suggestions, partial } = computeCompletions(textBefore, kind, umlModel?.nodes ?? []);
            const range = {
                startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
                startColumn: Math.max(1, position.column - partial.length), endColumn: position.column,
            };
            return {
                suggestions: suggestions.map(s => ({
                    label: s.label, kind: ITEM_KINDS[s.kind], detail: s.detail, insertText: s.insert, sortText: s.sortText, range,
                    // Для стрілок фільтруємо за вже введеними символами стрілки
                    filterText: s.kind === 'arrow' ? s.label : undefined,
                    insertTextRules: s.snippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
                })),
            };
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
