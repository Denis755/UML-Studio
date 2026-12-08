/**
 * Міст між станом застосунку та екземпляром Monaco Editor.
 *
 * Містить по одній текстовій моделі Monaco на кожну діаграму: завдяки цьому
 * стек скасування/повторення змін (History Manager) зберігається окремо
 * для кожної діаграми під час перемикання між ними.
 */
import type * as Monaco from 'monaco-editor';
import type { SourceRange, UmlDiagnostic } from '../model/uml-model';

type MonacoApi = typeof Monaco;

class EditorBridge {
    private editor?: Monaco.editor.IStandaloneCodeEditor;
    private monaco?: MonacoApi;
    private models = new Map<string, Monaco.editor.ITextModel>();
    private pendingReveal?: { diagramId: string; range: SourceRange };

    register(editor: Monaco.editor.IStandaloneCodeEditor, monaco: MonacoApi): void {
        this.editor = editor;
        this.monaco = monaco;
    }

    unregister(): void {
        this.editor = undefined;
    }

    /** Повертає (або створює) текстову модель діаграми. */
    getModel(diagramId: string, source: string): Monaco.editor.ITextModel {
        let model = this.models.get(diagramId);
        if (!model || model.isDisposed()) {
            const uri = this.monaco!.Uri.parse(`inmemory://diagram/${diagramId}.uml`);
            model = this.monaco!.editor.getModel(uri) ?? this.monaco!.editor.createModel(source, 'uml-dsl', uri);
            model.updateOptions({ tabSize: 4, insertSpaces: true });
            this.models.set(diagramId, model);
        } else if (model.getValue() !== source) {
            // Текст змінено поза редактором (наприклад, після імпорту) — оновлюємо зі збереженням історії.
            model.pushEditOperations([], [{ range: model.getFullModelRange(), text: source }], () => null);
        }
        return model;
    }

    diagramIdOf(model: Monaco.editor.ITextModel): string | undefined {
        for (const [id, m] of this.models) if (m === model) return id;
        return undefined;
    }

    disposeModel(diagramId: string): void {
        this.models.get(diagramId)?.dispose();
        this.models.delete(diagramId);
    }

    disposeModels(): void {
        for (const id of [...this.models.keys()]) this.disposeModel(id);
    }

    /** Переходить до фрагмента тексту діаграми й виділяє його. */
    reveal(diagramId: string, range: SourceRange): void {
        const editor = this.editor;
        const model = this.models.get(diagramId);
        if (!editor || !model || editor.getModel() !== model) {
            this.pendingReveal = { diagramId, range };
            return;
        }
        const r = { startLineNumber: range.startLine, startColumn: range.startColumn, endLineNumber: range.endLine, endColumn: range.endColumn };
        // Виділення «знизу вгору»: курсор стоїть на початку елемента, а не в кінці його блоку
        editor.setSelection({
            selectionStartLineNumber: range.endLine, selectionStartColumn: range.endColumn,
            positionLineNumber: range.startLine, positionColumn: range.startColumn,
        });
        editor.revealRangeInCenterIfOutsideViewport(r);
        editor.focus();
    }

    /** Викликається редактором після перемикання моделі. */
    flushPendingReveal(diagramId: string): void {
        if (this.pendingReveal?.diagramId === diagramId) {
            const { range } = this.pendingReveal;
            this.pendingReveal = undefined;
            this.reveal(diagramId, range);
        }
    }

    undo(): void {
        this.editor?.focus();
        this.editor?.trigger('toolbar', 'undo', null);
    }

    redo(): void {
        this.editor?.focus();
        this.editor?.trigger('toolbar', 'redo', null);
    }

    find(): void {
        this.editor?.focus();
        this.editor?.getAction('actions.find')?.run();
    }

    format(): void {
        this.editor?.getAction('editor.action.formatDocument')?.run();
    }

    setFontSize(size: number): void {
        this.editor?.updateOptions({ fontSize: size });
    }

    /** Відображає діагностику аналізатора маркерами (підкресленнями) у тексті. */
    setMarkers(diagramId: string, diagnostics: UmlDiagnostic[]): void {
        const monaco = this.monaco;
        const model = this.models.get(diagramId);
        if (!monaco || !model || model.isDisposed()) return;
        const severity = { error: monaco.MarkerSeverity.Error, warning: monaco.MarkerSeverity.Warning, info: monaco.MarkerSeverity.Info };
        monaco.editor.setModelMarkers(model, 'uml-dsl', diagnostics.map(d => ({
            severity: severity[d.severity],
            message: d.code ? `${d.message} [${d.code}]` : d.message,
            startLineNumber: d.range.startLine,
            startColumn: d.range.startColumn,
            endLineNumber: d.range.endLine,
            endColumn: Math.max(d.range.endColumn, d.range.startLine === d.range.endLine ? d.range.startColumn + 1 : d.range.endColumn),
        })));
    }
}

export const editorBridge = new EditorBridge();
