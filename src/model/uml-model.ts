/**
 * Внутрішня UML-модель діаграми, незалежна від синтаксису DSL.
 * Саме з нею працюють компонувальник (Layout Engine), SVG-рендерер,
 * пошук і експорт.
 */

export type DiagramKind = 'classDiagram' | 'useCaseDiagram' | 'sequenceDiagram' | 'activityDiagram';

export const DIAGRAM_KINDS: { kind: DiagramKind; title: string; short: string }[] = [
    { kind: 'classDiagram', title: 'Діаграма класів', short: 'Класи' },
    { kind: 'useCaseDiagram', title: 'Діаграма варіантів використання', short: 'Варіанти використання' },
    { kind: 'sequenceDiagram', title: 'Діаграма послідовності', short: 'Послідовність' },
    { kind: 'activityDiagram', title: 'Діаграма діяльності', short: 'Діяльність' },
];

/** Позиція фрагмента в тексті (рядки й стовпці нумеруються з 1, як у Monaco). */
export interface SourceRange {
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
    startOffset: number;
    endOffset: number;
}

export type NodeKind =
    | 'class' | 'interface' | 'enum' | 'package'
    | 'actor' | 'usecase' | 'system'
    | 'participant' | 'object' | 'database'
    | 'start' | 'end' | 'action' | 'decision' | 'merge' | 'fork' | 'join';

export interface UmlMember {
    text: string;
    isStatic: boolean;
    isAbstract: boolean;
    isOperation: boolean;
    range: SourceRange;
}

export interface UmlNode {
    id: string;
    kind: NodeKind;
    /** Ім'я в тексті (ідентифікатор). */
    name: string;
    /** Підпис для відображення (якщо заданий рядком). */
    label?: string;
    stereotype?: string;
    isAbstract?: boolean;
    attributes: UmlMember[];
    operations: UmlMember[];
    /** Ідентифікатор контейнера (пакета або межі системи). */
    parent?: string;
    range: SourceRange;
    /** Найгірша серйозність діагностики, що стосується елемента. */
    status?: 'error' | 'warning' | 'info';
}

export type EdgeKind =
    | 'association' | 'directedAssociation' | 'generalization' | 'realization' | 'dependency'
    | 'composition' | 'aggregation' | 'include' | 'extend'
    | 'syncMessage' | 'asyncMessage' | 'replyMessage' | 'controlFlow';

export interface UmlEdge {
    id: string;
    kind: EdgeKind;
    source: string;
    target: string;
    label?: string;
    sourceMult?: string;
    targetMult?: string;
    range: SourceRange;
    status?: 'error' | 'warning' | 'info';
}

/** Комбінований фрагмент діаграми послідовності. */
export interface UmlFragment {
    id: string;
    kind: 'alt' | 'opt' | 'loop' | 'par';
    sections: { condition?: string; firstMessage: number; lastMessage: number }[];
    depth: number;
    range: SourceRange;
}

export interface UmlModel {
    kind: DiagramKind;
    title?: string;
    nodes: UmlNode[];
    /** Для діаграми послідовності ребра — це повідомлення у порядку тексту. */
    edges: UmlEdge[];
    fragments: UmlFragment[];
}

export type Severity = 'error' | 'warning' | 'info';

export interface UmlDiagnostic {
    severity: Severity;
    message: string;
    code?: string;
    /** syntax — помилки лексичного/синтаксичного аналізу, semantic — валідатора. */
    source: 'syntax' | 'semantic';
    range: SourceRange;
}

export interface AnalysisResult {
    model: UmlModel | undefined;
    diagnostics: UmlDiagnostic[];
    hasSyntaxErrors: boolean;
}

export function countBySeverity(diagnostics: UmlDiagnostic[]): Record<Severity, number> {
    const r: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
    for (const d of diagnostics) r[d.severity]++;
    return r;
}
