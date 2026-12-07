/**
 * Layout Engine: обчислення координат елементів і маршрутів зв'язків.
 *
 * Для діаграм класів, варіантів використання й діяльності використовується
 * шаровий алгоритм ELK Layered (розвиток методу Сугіями) з бібліотеки elkjs:
 * вузли розподіляються по шарах, порядок у шарах підбирається для мінімізації
 * перетинів, ребра маршрутизуються ортогонально або ламаними.
 * Діаграма послідовності має фіксовану структуру (лінії життя + повідомлення
 * згори вниз), тому для неї використовується власний алгоритм (sequence-layout.ts).
 */
import ELK, { type ElkExtendedEdge, type ElkLabel, type ElkNode } from 'elkjs/lib/elk.bundled.js';
import type { EdgeKind, UmlEdge, UmlModel, UmlNode } from '../model/uml-model';
import { ACTOR, LINE_HEIGHT, measureText, wrapText } from './text-metrics';
import { layoutSequence, type SequenceLayout } from './sequence-layout';

export interface Point { x: number; y: number }

export interface LayoutNode {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    node: UmlNode;
    /** Рядки підпису після перенесення. */
    lines: string[];
    /** Для класів: висота заголовка й секції атрибутів. */
    headerHeight?: number;
    attributesHeight?: number;
}

export interface LayoutEdge {
    id: string;
    edge: UmlEdge;
    points: Point[];
    label?: { text: string; x: number; y: number; width: number; height: number };
}

export interface LayoutResult {
    width: number;
    height: number;
    nodes: LayoutNode[];
    edges: LayoutEdge[];
    sequence?: SequenceLayout;
}

const elk = new ELK();

// Розміри елементів нотації
export const CLASS = { minWidth: 120, paddingX: 10, stereotypeHeight: 15, nameHeight: 22, sectionPadding: 6, emptySection: 10 };
export { ACTOR };

/** Підпис, що відображається для зв'язку. */
export function edgeLabelText(edge: UmlEdge): string | undefined {
    if (edge.kind === 'include') return '«include»';
    if (edge.kind === 'extend') return '«extend»';
    if (edge.kind === 'controlFlow' && edge.label) return `[${edge.label}]`;
    return edge.label;
}

function displayName(node: UmlNode): string {
    return node.label ?? node.name;
}

interface Size { width: number; height: number; lines: string[]; headerHeight?: number; attributesHeight?: number }

/** Розрахунок розмірів вузла відповідно до його вмісту. */
export function measureNode(node: UmlNode): Size {
    switch (node.kind) {
        case 'class': case 'interface': case 'enum': {
            const name = displayName(node);
            const stereotype = node.stereotype ? `«${node.stereotype}»` : undefined;
            let width = Math.max(measureText(name, { bold: true, italic: node.isAbstract }), stereotype ? measureText(stereotype, { size: 11 }) : 0);
            for (const m of [...node.attributes, ...node.operations]) width = Math.max(width, measureText(m.text, { italic: m.isAbstract }));
            const headerHeight = 8 + (stereotype ? CLASS.stereotypeHeight : 0) + CLASS.nameHeight;
            const section = (n: number) => (n ? n * LINE_HEIGHT + 2 * CLASS.sectionPadding : CLASS.emptySection);
            const attributesHeight = section(node.attributes.length);
            const showOps = node.kind !== 'enum' || node.operations.length > 0;
            const height = headerHeight + attributesHeight + (showOps ? section(node.operations.length) : 0);
            return { width: Math.max(CLASS.minWidth, Math.ceil(width) + 2 * CLASS.paddingX), height, lines: [name], headerHeight, attributesHeight };
        }
        case 'actor': {
            const lines = wrapText(displayName(node), 120);
            const w = Math.max(...lines.map(l => measureText(l)));
            return { width: Math.max(ACTOR.minWidth, Math.ceil(w) + 8), height: ACTOR.figureHeight + 6 + lines.length * 16, lines };
        }
        case 'usecase': {
            const lines = wrapText(displayName(node), 150);
            const w = Math.max(...lines.map(l => measureText(l)));
            return { width: Math.max(110, Math.ceil(w) + 48), height: Math.max(46, lines.length * LINE_HEIGHT + 26), lines };
        }
        case 'action': {
            const lines = wrapText(displayName(node), 170);
            const w = Math.max(...lines.map(l => measureText(l)));
            return { width: Math.max(90, Math.ceil(w) + 30), height: Math.max(38, lines.length * LINE_HEIGHT + 18), lines };
        }
        case 'decision': {
            if (!node.label) return { width: 36, height: 36, lines: [] };
            const lines = wrapText(node.label, 130);
            const w = Math.max(...lines.map(l => measureText(l)));
            return { width: Math.max(40, Math.ceil(w) + 56), height: Math.max(40, lines.length * LINE_HEIGHT + 34), lines };
        }
        case 'merge': return { width: 36, height: 36, lines: [] };
        case 'fork': case 'join': return { width: 110, height: 8, lines: [] };
        case 'start': return { width: 26, height: 26, lines: [] };
        case 'end': return { width: 28, height: 28, lines: [] };
        default: {
            const lines = [displayName(node)];
            return { width: Math.max(90, measureText(lines[0]) + 24), height: 40, lines };
        }
    }
}

const DIRECTIONS: Record<string, string> = {
    classDiagram: 'UP',
    activityDiagram: 'DOWN',
};

const ROUTING: Record<string, string> = {
    classDiagram: 'ORTHOGONAL',
    activityDiagram: 'ORTHOGONAL',
};

/** Обчислює компонування діаграми. */
export async function layoutModel(model: UmlModel): Promise<LayoutResult> {
    if (model.kind === 'sequenceDiagram') {
        const sequence = layoutSequence(model);
        return { width: sequence.width, height: sequence.height, nodes: [], edges: [], sequence };
    }
    if (model.kind === 'useCaseDiagram') return layoutUseCase(model);

    const sizes = new Map<string, Size>();
    const elkNodes = new Map<string, ElkNode>();
    const root: ElkNode = {
        id: '__root',
        layoutOptions: {
            'elk.algorithm': 'layered',
            'elk.direction': DIRECTIONS[model.kind] ?? 'DOWN',
            'elk.edgeRouting': ROUTING[model.kind] ?? 'ORTHOGONAL',
            'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
            'elk.spacing.nodeNode': '40',
            'elk.layered.spacing.nodeNodeBetweenLayers': model.kind === 'activityDiagram' ? '40' : '70',
            'elk.spacing.edgeNode': '20',
            'elk.spacing.edgeEdge': '14',
            'elk.spacing.edgeLabel': '4',
            'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
            'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
            'elk.json.shapeCoords': 'ROOT',
            'elk.json.edgeCoords': 'ROOT',
            'elk.padding': '[top=24,left=24,bottom=24,right=24]',
        },
        children: [],
        edges: [],
    };

    for (const node of model.nodes) {
        const container = node.kind === 'package' || node.kind === 'system';
        const elkNode: ElkNode = { id: node.id, children: [] };
        if (container) {
            elkNode.layoutOptions = {
                'elk.padding': node.kind === 'system' ? '[top=44,left=20,bottom=20,right=20]' : '[top=40,left=16,bottom=16,right=16]',
            };
            const labelWidth = measureText(displayName(node), { bold: true }) + 40;
            elkNode.layoutOptions['elk.nodeSize.minimum'] = `(${Math.ceil(labelWidth)}, 60)`;
            elkNode.layoutOptions['elk.nodeSize.constraints'] = 'MINIMUM_SIZE';
            sizes.set(node.id, { width: 0, height: 0, lines: [displayName(node)] });
        } else {
            const size = measureNode(node);
            sizes.set(node.id, size);
            elkNode.width = size.width;
            elkNode.height = size.height;
        }
        elkNodes.set(node.id, elkNode);
    }
    for (const node of model.nodes) {
        const parent = node.parent ? elkNodes.get(node.parent) : root;
        (parent ?? root).children!.push(elkNodes.get(node.id)!);
    }

    for (const edge of model.edges) {
        const text = edgeLabelText(edge);
        const labels: ElkLabel[] = text ? [{ id: `${edge.id}_label`, text, width: measureText(text, { size: 12 }) + 6, height: 16 }] : [];
        const elkEdge: ElkExtendedEdge = { id: edge.id, sources: [edge.source], targets: [edge.target], labels };
        root.edges!.push(elkEdge);
    }

    const result = await elk.layout(root);

    const nodes: LayoutNode[] = [];
    const visit = (n: ElkNode) => {
        for (const child of n.children ?? []) {
            const umlNode = model.nodes.find(m => m.id === child.id)!;
            const size = sizes.get(child.id)!;
            nodes.push({
                id: child.id, x: child.x ?? 0, y: child.y ?? 0, width: child.width ?? size.width, height: child.height ?? size.height,
                node: umlNode, lines: size.lines, headerHeight: size.headerHeight, attributesHeight: size.attributesHeight,
            });
            visit(child);
        }
    };
    visit(result);

    const edges: LayoutEdge[] = [];
    const collectEdges = (n: ElkNode) => {
        for (const e of (n.edges ?? []) as ElkExtendedEdge[]) {
            const edge = model.edges.find(m => m.id === e.id)!;
            const section = e.sections?.[0];
            const points: Point[] = section ? [section.startPoint, ...(section.bendPoints ?? []), section.endPoint] : [];
            const label = e.labels?.[0];
            edges.push({
                id: e.id, edge, points,
                label: label?.text ? { text: label.text, x: label.x ?? 0, y: label.y ?? 0, width: label.width ?? 0, height: label.height ?? 0 } : undefined,
            });
        }
        for (const child of n.children ?? []) collectEdges(child);
    };
    collectEdges(result);

    return { width: result.width ?? 0, height: result.height ?? 0, nodes, edges };
}

/** Чи має зв'язок пунктирну лінію. */
export function isDashed(kind: EdgeKind): boolean {
    return kind === 'realization' || kind === 'dependency' || kind === 'include' || kind === 'extend' || kind === 'replyMessage';
}

// ---------------------------------------------------------------------------
// Діаграма варіантів використання
// ---------------------------------------------------------------------------

const UC = { pad: 24, actorGap: 90, columnGap: 60, rowGap: 24, actorRowGap: 40, systemGap: 30, sysTop: 48, sysSide: 30, sysBottom: 24 };

/**
 * Компонування діаграми варіантів використання (власний алгоритм).
 *
 * 1. Варіанти використання кожної межі системи розподіляються по стовпцях
 *    за найдовшим шляхом відношень include/extend/узагальнення
 *    (базові варіанти — ліворуч, включені й розширення — праворуч).
 * 2. Порядок у стовпцях визначається методом барицентрів за пов'язаними
 *    акторами та варіантами попереднього стовпця.
 * 3. Основні актори розміщуються ліворуч від системи, другорядні (на яких
 *    спрямовано асоціацію від варіанта) — праворуч; кожен актор вирівнюється
 *    по вертикалі за середнім положенням своїх варіантів використання.
 * Зв'язки, як прийнято в нотації UML, малюються прямими лініями.
 */
async function layoutUseCase(model: UmlModel): Promise<LayoutResult> {
    const byId = new Map(model.nodes.map(n => [n.id, n]));
    const sizes = new Map<string, Size>();
    for (const n of model.nodes) if (n.kind !== 'system') sizes.set(n.id, measureNode(n));
    const neighbours = new Map<string, string[]>();
    for (const e of model.edges) {
        (neighbours.get(e.source) ?? neighbours.set(e.source, []).get(e.source)!).push(e.target);
        (neighbours.get(e.target) ?? neighbours.set(e.target, []).get(e.target)!).push(e.source);
    }

    // Основні й другорядні актори
    const actors = model.nodes.filter(n => n.kind === 'actor');
    const primary = new Set<string>(), secondary = new Set<string>();
    for (const e of model.edges) {
        const s = byId.get(e.source)!, t = byId.get(e.target)!;
        if (e.kind !== 'association' && e.kind !== 'directedAssociation') continue;
        if (s.kind === 'actor' && t.kind !== 'actor') primary.add(s.id);
        if (t.kind === 'actor' && s.kind !== 'actor') secondary.add(t.id);
    }
    // Узагальнення акторів: нащадок стоїть у тому ж стовпці, що й предок
    for (let i = 0; i < 3; i++) {
        for (const e of model.edges) {
            if (e.kind !== 'generalization') continue;
            const [c, p] = [e.source, e.target];
            if (byId.get(c)?.kind !== 'actor') continue;
            if (primary.has(p) || primary.has(c)) { primary.add(p); primary.add(c); }
        }
    }
    const leftActors = actors.filter(a => primary.has(a.id) || !secondary.has(a.id));
    const rightActors = actors.filter(a => !leftActors.includes(a));
    const actorIndex = new Map<string, number>(leftActors.map((a, i) => [a.id, i]));
    rightActors.forEach((a, i) => actorIndex.set(a.id, i));

    // Групи варіантів: межі систем + «віртуальна» група для варіантів поза межами
    const systems = model.nodes.filter(n => n.kind === 'system');
    const groups: { system?: UmlNode; ucs: UmlNode[] }[] = systems.map(sys => ({ system: sys, ucs: model.nodes.filter(n => n.kind === 'usecase' && n.parent === sys.id) }));
    const loose = model.nodes.filter(n => n.kind === 'usecase' && !n.parent);
    if (loose.length || !groups.length) groups.push({ ucs: loose });

    const placed = new Map<string, LayoutNode>();
    const actorColumnWidth = (list: UmlNode[]) => Math.max(0, ...list.map(a => sizes.get(a.id)!.width));
    const leftWidth = actorColumnWidth(leftActors);
    const groupX = UC.pad + (leftActors.length ? leftWidth + UC.actorGap : 0);
    let y = UC.pad;
    let maxRight = groupX;
    const systemNodes: LayoutNode[] = [];

    for (const group of groups) {
        const ids = new Set(group.ucs.map(n => n.id));
        // Ребра для шарування: include базовий→включений; extend/узагальнення: базовий/предок→розширення/нащадок
        const next = new Map<string, string[]>();
        for (const e of model.edges) {
            if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target) continue;
            const [from, to] = e.kind === 'include' ? [e.source, e.target] : [e.target, e.source];
            (next.get(from) ?? next.set(from, []).get(from)!).push(to);
        }
        const layer = new Map<string, number>();
        const visiting = new Set<string>();
        const depth = (id: string): number => {
            if (layer.has(id)) return layer.get(id)!;
            if (visiting.has(id)) return 0;
            visiting.add(id);
            let d = 0;
            for (const [from, tos] of next) if (tos.includes(id)) d = Math.max(d, depth(from) + 1);
            visiting.delete(id);
            layer.set(id, d);
            return d;
        };
        group.ucs.forEach(n => depth(n.id));
        const columns: UmlNode[][] = [];
        for (const n of group.ucs) (columns[layer.get(n.id)!] ??= []).push(n);

        // Порядок у стовпцях: барицентри
        const position = new Map<string, number>();
        columns.forEach((col, ci) => {
            const key = (n: UmlNode) => {
                const ref = (neighbours.get(n.id) ?? []).map(id => {
                    const m = byId.get(id)!;
                    if (m.kind === 'actor') return (actorIndex.get(id) ?? 0) + 0.5;
                    return ci > 0 && layer.get(id) === ci - 1 ? position.get(id) : undefined;
                }).filter((v): v is number => v !== undefined);
                return ref.length ? ref.reduce((a, b) => a + b, 0) / ref.length : Number.MAX_SAFE_INTEGER;
            };
            const keys = new Map(col.map(n => [n.id, key(n)]));
            col.sort((a, b) => keys.get(a.id)! - keys.get(b.id)! || group.ucs.indexOf(a) - group.ucs.indexOf(b));
            col.forEach((n, i) => position.set(n.id, i + 0.5));
        });

        const colHeights = columns.map(col => col.reduce((h, n) => h + sizes.get(n.id)!.height, 0) + Math.max(0, col.length - 1) * UC.rowGap);
        const innerHeight = Math.max(40, ...colHeights);
        const side = group.system ? UC.sysSide : 0;
        const top = group.system ? UC.sysTop : 0;
        let x = groupX + side;
        columns.forEach((col, ci) => {
            const width = Math.max(...col.map(n => sizes.get(n.id)!.width));
            let cy = y + top + (innerHeight - colHeights[ci]) / 2;
            for (const n of col) {
                const size = sizes.get(n.id)!;
                placed.set(n.id, { id: n.id, x: x + (width - size.width) / 2, y: cy, width: size.width, height: size.height, node: n, lines: size.lines });
                cy += size.height + UC.rowGap;
            }
            x += width + UC.columnGap;
        });
        const contentWidth = Math.max(0, x - UC.columnGap - groupX - side);
        if (group.system) {
            const label = displayName(group.system);
            const width = Math.max(contentWidth + 2 * side, measureText(label, { bold: true }) + 60);
            const height = top + innerHeight + UC.sysBottom;
            // Центруємо вміст, якщо заголовок ширший за стовпці
            const shift = (width - contentWidth - 2 * side) / 2;
            if (shift > 0) for (const n of group.ucs) placed.get(n.id)!.x += shift;
            systemNodes.push({ id: group.system.id, x: groupX, y, width, height, node: group.system, lines: [label] });
            maxRight = Math.max(maxRight, groupX + width);
            y += height + UC.systemGap;
        } else {
            maxRight = Math.max(maxRight, groupX + contentWidth);
            y += innerHeight + UC.systemGap;
        }
    }
    const contentBottom = y - UC.systemGap;

    // Актори: вирівнювання за середнім положенням пов'язаних варіантів
    const placeActors = (list: UmlNode[], columnX: number, columnWidth: number) => {
        const desired = list.map(a => {
            const ys = (neighbours.get(a.id) ?? []).map(id => placed.get(id)).filter((m): m is LayoutNode => !!m).map(m => m.y + m.height / 2);
            return { a, y: ys.length ? ys.reduce((p, q) => p + q, 0) / ys.length : Number.MAX_SAFE_INTEGER };
        });
        // Актори без зв'язків з варіантами — біля пов'язаних з ними акторів (узагальнення)
        desired.sort((p, q) => p.y - q.y);
        let prevBottom = -Infinity;
        for (const d of desired) {
            const size = sizes.get(d.a.id)!;
            const wantTop = d.y === Number.MAX_SAFE_INTEGER ? prevBottom + UC.actorRowGap : d.y - 28;
            const top = Math.max(UC.pad, wantTop, prevBottom + UC.actorRowGap);
            placed.set(d.a.id, { id: d.a.id, x: columnX + (columnWidth - size.width) / 2, y: top, width: size.width, height: size.height, node: d.a, lines: size.lines });
            prevBottom = top + size.height;
        }
    };
    placeActors(leftActors, UC.pad, leftWidth);
    const rightX = maxRight + UC.actorGap;
    placeActors(rightActors, rightX, actorColumnWidth(rightActors));

    const nodes = [...systemNodes, ...placed.values()];
    const width = (rightActors.length ? rightX + actorColumnWidth(rightActors) : maxRight) + UC.pad;
    const height = Math.max(contentBottom, ...nodes.map(n => n.y + n.height)) + UC.pad;

    const edges: LayoutEdge[] = model.edges.map(edge => {
        const a = placed.get(edge.source)!, b = placed.get(edge.target)!;
        const ca = { x: a.x + a.width / 2, y: a.node.kind === 'actor' ? a.y + 28 : a.y + a.height / 2 };
        const cb = { x: b.x + b.width / 2, y: b.node.kind === 'actor' ? b.y + 28 : b.y + b.height / 2 };
        const p1 = clipToShape(a, cb), p2 = clipToShape(b, ca);
        const text = edgeLabelText(edge);
        let label: LayoutEdge['label'];
        if (text) {
            const w = measureText(text, { size: 12 }) + 6;
            label = { text, x: (p1.x + p2.x) / 2 - w / 2, y: (p1.y + p2.y) / 2 - 18, width: w, height: 16 };
        }
        return { id: edge.id, edge, points: [p1, p2], label };
    });
    return { width, height, nodes, edges };
}

/** Точка перетину відрізка «центр фігури → target» з межею фігури. */
function clipToShape(n: LayoutNode, target: Point): Point {
    const cx = n.x + n.width / 2, cy = n.y + n.height / 2;
    const dx = target.x - cx, dy = target.y - cy;
    if (dx === 0 && dy === 0) return { x: cx, y: cy };
    if (n.node.kind === 'usecase') {
        const rx = n.width / 2, ry = n.height / 2;
        const k = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry));
        return { x: cx + dx * k, y: cy + dy * k };
    }
    // Прямокутник (для актора — область фігурки без підпису)
    const hw = n.node.kind === 'actor' ? 18 : n.width / 2;
    const hh = n.node.kind === 'actor' ? 28 : n.height / 2;
    const ccy = n.node.kind === 'actor' ? n.y + 28 : cy;
    const ddy = target.y - ccy;
    const k = Math.min(dx !== 0 ? hw / Math.abs(dx) : Infinity, ddy !== 0 ? hh / Math.abs(ddy) : Infinity);
    return { x: cx + dx * k, y: ccy + ddy * k };
}
