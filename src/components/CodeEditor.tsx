/**
 * Code Editor: текстовий редактор DSL на базі Monaco Editor
 * з підсвічуванням синтаксису, автодоповненням і позначенням помилок.
 */
import { useEffect, useRef } from 'react';
import type * as Monaco from 'monaco-editor';
import { setupMonaco } from '../editor/monaco-setup';
import { editorBridge } from '../editor/editor-bridge';
import { findElementAtOffset } from '../language/uml-analyzer';
import { useAppStore } from '../store/app-store';

export function CodeEditor() {
    const containerRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
    const viewStates = useRef(new Map<string, Monaco.editor.ICodeEditorViewState | null>());
    const currentId = useRef<string | null>(null);
    const activeId = useAppStore(s => s.activeId);
    const fontSize = useAppStore(s => s.project?.settings.editorFontSize ?? 14);
    const diagnostics = useAppStore(s => (s.activeId ? s.states[s.activeId]?.analysis?.diagnostics : undefined));

    // Створення редактора
    useEffect(() => {
        const monaco = setupMonaco();
        const editor = monaco.editor.create(containerRef.current!, {
            model: null,
            theme: 'uml-light',
            fontSize,
            fontFamily: "Consolas, 'Cascadia Code', 'Courier New', monospace",
            minimap: { enabled: false },
            automaticLayout: true,
            scrollBeyondLastLine: false,
            renderWhitespace: 'none',
            wordWrap: 'off',
            tabSize: 4,
            fixedOverflowWidgets: true,
            lineNumbersMinChars: 3,
            glyphMargin: false,
            folding: true,
            padding: { top: 8 },
            suggest: { showWords: false },
            stickyScroll: { enabled: false },
            // Українські літери (і, а, о…) не позначаємо як «схожі на латинські»
            unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false },
        });
        editorRef.current = editor;
        editorBridge.register(editor, monaco);

        const changeSub = editor.onDidChangeModelContent(() => {
            const id = currentId.current;
            const model = editor.getModel();
            if (id && model) useAppStore.getState().updateSource(id, model.getValue());
        });
        const cursorSub = editor.onDidChangeCursorPosition(e => {
            const store = useAppStore.getState();
            store.setCursor(e.position.lineNumber, e.position.column);
            const id = currentId.current;
            const model = editor.getModel();
            if (!id || !model || !editor.hasTextFocus()) return;
            const analysisModel = store.states[id]?.analysis?.model;
            if (!analysisModel) return;
            const elementId = findElementAtOffset(analysisModel, model.getOffsetAt(e.position));
            if (elementId && store.selection?.elementId !== elementId) store.select({ diagramId: id, elementId });
        });

        return () => {
            changeSub.dispose();
            cursorSub.dispose();
            editorBridge.unregister();
            editor.dispose();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Перемикання діаграми
    useEffect(() => {
        const editor = editorRef.current;
        if (!editor) return;
        if (currentId.current) viewStates.current.set(currentId.current, editor.saveViewState());
        currentId.current = activeId;
        if (!activeId) {
            editor.setModel(null);
            return;
        }
        const diagram = useAppStore.getState().diagrams.find(d => d.id === activeId);
        if (!diagram) return;
        const model = editorBridge.getModel(activeId, diagram.source);
        editor.setModel(model);
        const vs = viewStates.current.get(activeId);
        if (vs) editor.restoreViewState(vs);
        editorBridge.flushPendingReveal(activeId);
        const diags = useAppStore.getState().states[activeId]?.analysis?.diagnostics;
        if (diags) editorBridge.setMarkers(activeId, diags);
    }, [activeId]);

    useEffect(() => {
        editorRef.current?.updateOptions({ fontSize });
    }, [fontSize]);

    useEffect(() => {
        if (activeId && diagnostics) editorBridge.setMarkers(activeId, diagnostics);
    }, [activeId, diagnostics]);

    return <div className="code-editor" ref={containerRef} />;
}
