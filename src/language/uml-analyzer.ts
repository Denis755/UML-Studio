/**
 * Аналіз текстового опису діаграми: синтаксичний розбір (DSL Parser),
 * синтаксична й семантична валідація та побудова внутрішньої UML-моделі
 * (частина компонента Model Manager).
 */
import { GrammarUtils, URI, type AstNode, type LangiumDocument } from 'langium';
import {
    isActivityNode, isActor, isClassifier, isFragment, isPackage, isParticipant,
    isRelationship, isSystemBoundary, isUseCase,
    type Diagram, type Element, type Member,
} from './generated/ast.js';
import { createUmlServices } from './uml-module.js';
import { buildSymbolTable, relationshipLabel } from './uml-utils.js';
import type {
    AnalysisResult, DiagramKind, EdgeKind, SourceRange, UmlDiagnostic, UmlEdge, UmlFragment,
    UmlMember, UmlModel, UmlNode,
} from '../model/uml-model.js';

const services = createUmlServices();

/** Черга, що гарантує послідовну обробку документів збирачем Langium. */
let queue: Promise<unknown> = Promise.resolve();
let counter = 0;

/** Аналізує текст DSL і повертає модель та діагностику. */
export function analyzeDsl(text: string): Promise<AnalysisResult> {
    const task = queue.then(() => doAnalyze(text));
    queue = task.catch(() => undefined);
    return task;
}

async function doAnalyze(text: string): Promise<AnalysisResult> {
    const { shared } = services;
    const uri = URI.parse(`memory:///diagram-${++counter}.uml`);
    const document = shared.workspace.LangiumDocumentFactory.fromString<Diagram>(text, uri);
    shared.workspace.LangiumDocuments.addDocument(document);
    try {
        await shared.workspace.DocumentBuilder.build([document], { validation: true });
        return collectResult(document);
    } finally {
        shared.workspace.LangiumDocuments.deleteDocument(uri);
    }
}

function collectResult(document: LangiumDocument<Diagram>): AnalysisResult {
    const text = document.textDocument.getText();
    const lineOffsets = computeLineOffsets(text);
    const toRange = (r: { start: { line: number; character: number }; end: { line: number; character: number } }): SourceRange => ({
        startLine: r.start.line + 1,
        startColumn: r.start.character + 1,
        endLine: r.end.line + 1,
        endColumn: r.end.character + 1,
        startOffset: (lineOffsets[r.start.line] ?? 0) + r.start.character,
        endOffset: (lineOffsets[r.end.line] ?? 0) + r.end.character,
    });

    const { lexerErrors, parserErrors } = document.parseResult;
    const hasSyntaxErrors = lexerErrors.length > 0 || parserErrors.length > 0;
    const diagnostics: UmlDiagnostic[] = (document.diagnostics ?? []).map(d => {
        const code = typeof d.code === 'string' ? d.code : (d.data as { code?: string } | undefined)?.code;
        const isSyntax = code === 'lexing-error' || code === 'parsing-error' || !code?.startsWith('UML-');
        return {
            severity: d.severity === 1 ? 'error' : d.severity === 2 ? 'warning' : 'info',
            message: typeof d.message === 'string' ? d.message : d.message.value,
            code: isSyntax ? (code === 'lexing-error' ? 'LEX' : 'SYNTAX') : code,
            source: isSyntax ? 'syntax' : 'semantic',
            range: toRange(d.range),
        } satisfies UmlDiagnostic;
    });
    diagnostics.sort((a, b) => a.range.startOffset - b.range.startOffset);

    const root = document.parseResult.value;
    const model = root?.kind ? buildModel(root, toRange) : undefined;
    if (model) applyStatuses(model, diagnostics);
    return { model, diagnostics, hasSyntaxErrors };
}

function computeLineOffsets(text: string): number[] {
    const offsets = [0];
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '\n') offsets.push(i + 1);
    }
    return offsets;
}

type RangeMapper = (r: { start: { line: number; character: number }; end: { line: number; character: number } }) => SourceRange;

const EMPTY_RANGE = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };

function nodeRange(node: AstNode, toRange: RangeMapper): SourceRange {
    return toRange(node.$cstNode?.range ?? EMPTY_RANGE);
}

function propertyRange(node: AstNode, property: string, toRange: RangeMapper): SourceRange {
    const cst = node.$cstNode ? GrammarUtils.findNodeForProperty(node.$cstNode, property) : undefined;
    return toRange((cst ?? node.$cstNode)?.range ?? EMPTY_RANGE);
}

const ARROW_KINDS: Record<string, Record<string, EdgeKind>> = {
    classDiagram: {
        '--': 'association', '-->': 'directedAssociation', '--|>': 'generalization', '..|>': 'realization',
        '..>': 'dependency', '*--': 'composition', 'o--': 'aggregation',
    },
    useCaseDiagram: { '--': 'association', '-->': 'directedAssociation', '--|>': 'generalization', '..>': 'include' },
    sequenceDiagram: { '->': 'syncMessage', '->>': 'asyncMessage', '-->': 'replyMessage', '..>': 'replyMessage', '-->>': 'asyncMessage' },
    activityDiagram: { '->': 'controlFlow', '-->': 'controlFlow' },
};

function memberText(m: Member, owner: string): string {
    if (owner === 'enum' && !m.operation) return m.name;
    const vis = m.visibility ?? '';
    const params = m.operation ? `(${m.params.map(p => (p.type ? `${p.name}: ${p.type}` : p.name)).join(', ')})` : '';
    const type = m.type ? `: ${m.type}` : '';
    const mult = m.multiplicity ? ` ${m.multiplicity}` : '';
    return `${vis}${m.name}${params}${type}${mult}`;
}

/** Перетворює AST на внутрішню модель (одне джерело істини для рендерингу). */
export function buildModel(diagram: Diagram, toRange: RangeMapper): UmlModel {
    const kind = diagram.kind as DiagramKind;
    const nodes: UmlNode[] = [];
    const edges: UmlEdge[] = [];
    const fragments: UmlFragment[] = [];
    const names = new Set<string>();
    // Імена всіх оголошених елементів: зв'язки з неоголошеними кінцями не відображаються
    // (про них повідомляє валідатор).
    const declared = buildSymbolTable(diagram);
    let systemCounter = 0;
    let edgeCounter = 0;

    const addEdge = (e: Omit<UmlEdge, 'id' | 'range'>, range: SourceRange) => {
        if (!declared.has(e.source) || !declared.has(e.target)) return;
        edges.push({ ...e, id: `e${edgeCounter++}`, range });
    };

    const visit = (elements: Element[], parent: string | undefined, depth: number) => {
        for (const e of elements) {
            const range = nodeRange(e, toRange);
            if (isClassifier(e)) {
                if (names.has(e.name)) continue;
                names.add(e.name);
                const toMember = (m: Member): UmlMember => ({
                    text: memberText(m, e.kind), isStatic: m.static, isAbstract: m.abstract,
                    isOperation: m.operation, range: nodeRange(m, toRange),
                });
                nodes.push({
                    id: e.name, kind: e.kind, name: e.name, label: e.label,
                    // Абстрактність показується і курсивом імені, і явною позначкою «abstract» над ним
                    stereotype: [
                        e.abstract && e.kind === 'class' ? 'abstract' : undefined,
                        e.stereotype?.name ?? (e.kind === 'interface' ? 'interface' : e.kind === 'enum' ? 'enumeration' : undefined),
                    ].filter(Boolean).join(', ') || undefined,
                    isAbstract: e.abstract,
                    attributes: e.members.filter(m => !m.operation).map(toMember),
                    operations: e.members.filter(m => m.operation).map(toMember),
                    parent, range,
                });
                for (const s of e.superTypes) {
                    addEdge({ kind: 'generalization', source: e.name, target: s }, propertyRange(e, 'superTypes', toRange));
                }
                for (const i of e.interfaces) {
                    addEdge({ kind: 'realization', source: e.name, target: i }, propertyRange(e, 'interfaces', toRange));
                }
            } else if (isPackage(e)) {
                if (!names.has(e.name)) {
                    names.add(e.name);
                    nodes.push({ id: e.name, kind: 'package', name: e.name, label: e.label, attributes: [], operations: [], parent, range });
                }
                visit(e.elements, e.name, depth);
            } else if (isSystemBoundary(e)) {
                const id = `__system${systemCounter++}`;
                nodes.push({ id, kind: 'system', name: id, label: e.label, attributes: [], operations: [], parent, range });
                visit(e.elements, id, depth);
            } else if (isActor(e) || isUseCase(e) || isParticipant(e) || isActivityNode(e)) {
                if (names.has(e.name)) continue;
                names.add(e.name);
                const nodeKind = isActor(e) ? 'actor' : isUseCase(e) ? 'usecase' : e.kind;
                nodes.push({ id: e.name, kind: nodeKind, name: e.name, label: e.label, attributes: [], operations: [], parent, range });
            } else if (isFragment(e)) {
                const fragment: UmlFragment = { id: `f${fragments.length}`, kind: e.kind, sections: [], depth, range };
                fragments.push(fragment);
                const first = edges.length;
                visit(e.elements, parent, depth + 1);
                fragment.sections.push({ condition: e.condition, firstMessage: first, lastMessage: edges.length - 1 });
                for (const part of e.elseParts) {
                    const start = edges.length;
                    visit(part.elements, parent, depth + 1);
                    fragment.sections.push({ condition: part.condition, firstMessage: start, lastMessage: edges.length - 1 });
                }
            } else if (isRelationship(e)) {
                let edgeKind = ARROW_KINDS[kind]?.[e.arrow];
                if (!edgeKind || !e.source || !e.target) continue;
                const label = relationshipLabel(e);
                if (edgeKind === 'include' && label?.toLowerCase() === 'extend') edgeKind = 'extend';
                addEdge({
                    kind: edgeKind, source: e.source, target: e.target,
                    label: edgeKind === 'include' || edgeKind === 'extend' ? undefined : label,
                    sourceMult: e.sourceMult, targetMult: e.targetMult,
                }, range);
            }
        }
    };
    visit(diagram.elements, undefined, 0);

    return { kind, title: diagram.title, nodes, edges, fragments };
}

const SEVERITY_RANK = { info: 1, warning: 2, error: 3 } as const;

/** Позначає елементи й зв'язки моделі, яких стосуються діагностичні повідомлення. */
function applyStatuses(model: UmlModel, diagnostics: UmlDiagnostic[]): void {
    for (const d of diagnostics) {
        if (d.source !== 'semantic') continue;
        const inside = (r: SourceRange) => d.range.startOffset >= r.startOffset && d.range.endOffset <= r.endOffset;
        const targets: { status?: 'error' | 'warning' | 'info' }[] = [];
        // Найвужчий елемент, що містить діагностику
        let best: UmlNode | UmlEdge | undefined;
        for (const item of [...model.nodes.filter(n => n.kind !== 'system' && n.kind !== 'package'), ...model.edges]) {
            if (inside(item.range) && (!best || item.range.endOffset - item.range.startOffset < best.range.endOffset - best.range.startOffset)) best = item;
        }
        if (best) targets.push(best);
        for (const t of targets) {
            if (!t.status || SEVERITY_RANK[d.severity] > SEVERITY_RANK[t.status]) t.status = d.severity;
        }
    }
}

/** Знаходить вузол AST, що відповідає зміщенню в тексті (для синхронізації редактора й полотна). */
export function findElementAtOffset(model: UmlModel, offset: number): string | undefined {
    let best: UmlNode | UmlEdge | undefined;
    for (const item of [...model.nodes, ...model.edges]) {
        if (offset >= item.range.startOffset && offset <= item.range.endOffset) {
            if (!best || item.range.endOffset - item.range.startOffset < best.range.endOffset - best.range.startOffset) best = item;
        }
    }
    return best?.id;
}

