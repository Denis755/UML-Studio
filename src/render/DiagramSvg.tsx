/**
 * SVG Renderer: перетворення результату компонування на SVG-подання.
 * Кожен вид UML-елемента реалізовано окремим React-компонентом.
 *
 * Стилі задаються атрибутами SVG (а не CSS-класами), тому той самий
 * компонент використовується і для полотна, і для експорту в SVG/PNG.
 */
import { memo, type ReactNode } from 'react';
import type { EdgeKind, UmlNode } from '../model/uml-model';
import { CLASS, edgeLabelText, isDashed, type LayoutEdge, type LayoutNode, type LayoutResult, type Point } from '../layout/layout-engine';
import type { SeqFragment, SeqMessage, SeqParticipant, SequenceLayout } from '../layout/sequence-layout';
import { FONT_FAMILY, FONT_SIZE, LINE_HEIGHT } from '../layout/text-metrics';

export const COLORS = {
    stroke: '#1f2937',
    text: '#111827',
    muted: '#4b5563',
    classHeader: '#e6ecfb',
    classBody: '#ffffff',
    interfaceHeader: '#e7f6ee',
    enumHeader: '#fbf1dc',
    usecase: '#eef5ff',
    action: '#eef5ff',
    package: '#f8fafc',
    system: '#fbfcfe',
    participant: '#e6ecfb',
    fragment: '#ffffff',
    error: '#dc2626',
    warning: '#d97706',
    selected: '#2563eb',
};

export interface DiagramSvgProps {
    layout: LayoutResult;
    /** Префікс ідентифікаторів маркерів (щоб кілька SVG на сторінці не конфліктували). */
    idPrefix: string;
    selectedId?: string | null;
    onSelect?: (id: string) => void;
    /** Показувати кольорові позначки помилок/попереджень (на полотні так, в експорті ні). */
    showStatus?: boolean;
    background?: string;
    scale?: number;
    title?: string;
}

function strokeFor(status: UmlNode['status'], selected: boolean, showStatus: boolean): { stroke: string; width: number } {
    if (selected) return { stroke: COLORS.selected, width: 2.5 };
    if (showStatus && status === 'error') return { stroke: COLORS.error, width: 2 };
    if (showStatus && status === 'warning') return { stroke: COLORS.warning, width: 1.8 };
    return { stroke: COLORS.stroke, width: 1.2 };
}

const textProps = { fontFamily: FONT_FAMILY, fontSize: FONT_SIZE, fill: COLORS.text } as const;

// ---------------------------------------------------------------------------
// Маркери кінців ліній
// ---------------------------------------------------------------------------
function Markers({ p }: { p: string }) {
    const common = { markerUnits: 'userSpaceOnUse' as const, orient: 'auto-start-reverse' };
    return (
        <defs>
            <marker id={`${p}-triangle`} viewBox="0 0 14 14" refX="13" refY="7" markerWidth="14" markerHeight="14" {...common}>
                <path d="M1,1 L13,7 L1,13 z" fill="#ffffff" stroke={COLORS.stroke} strokeWidth="1.2" />
            </marker>
            <marker id={`${p}-open`} viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" {...common}>
                <path d="M1,1 L11,6 L1,11" fill="none" stroke={COLORS.stroke} strokeWidth="1.2" />
            </marker>
            <marker id={`${p}-filled`} viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" {...common}>
                <path d="M1,1 L11,6 L1,11 z" fill={COLORS.stroke} stroke={COLORS.stroke} strokeWidth="1" />
            </marker>
            <marker id={`${p}-diamond-filled`} viewBox="0 0 20 12" refX="19" refY="6" markerWidth="20" markerHeight="12" {...common}>
                <path d="M1,6 L10,1 L19,6 L10,11 z" fill={COLORS.stroke} stroke={COLORS.stroke} strokeWidth="1" />
            </marker>
            <marker id={`${p}-diamond-hollow`} viewBox="0 0 20 12" refX="19" refY="6" markerWidth="20" markerHeight="12" {...common}>
                <path d="M1,6 L10,1 L19,6 L10,11 z" fill="#ffffff" stroke={COLORS.stroke} strokeWidth="1.2" />
            </marker>
        </defs>
    );
}

function markersFor(kind: EdgeKind, p: string): { start?: string; end?: string } {
    switch (kind) {
        case 'generalization': case 'realization': return { end: `url(#${p}-triangle)` };
        case 'directedAssociation': case 'dependency': case 'include': case 'extend':
        case 'asyncMessage': case 'replyMessage': return { end: `url(#${p}-open)` };
        case 'syncMessage': case 'controlFlow': return { end: `url(#${p}-filled)` };
        case 'composition': return { start: `url(#${p}-diamond-filled)` };
        case 'aggregation': return { start: `url(#${p}-diamond-hollow)` };
        default: return {};
    }
}

// ---------------------------------------------------------------------------
// Вузли
// ---------------------------------------------------------------------------
interface NodeProps { n: LayoutNode; selected: boolean; showStatus: boolean }

function ClassShape({ n, selected, showStatus }: NodeProps) {
    const { node } = n;
    const s = strokeFor(node.status, selected, showStatus);
    const header = n.headerHeight ?? 30;
    const attrH = n.attributesHeight ?? CLASS.emptySection;
    const fill = node.kind === 'interface' ? COLORS.interfaceHeader : node.kind === 'enum' ? COLORS.enumHeader : COLORS.classHeader;
    const showOps = node.kind !== 'enum' || node.operations.length > 0;
    const cx = n.x + n.width / 2;
    let y = n.y + 8;
    const parts: ReactNode[] = [];
    if (node.stereotype) {
        y += CLASS.stereotypeHeight;
        parts.push(<text key="st" x={cx} y={y - 3} textAnchor="middle" {...textProps} fontSize={11} fill={COLORS.muted}>«{node.stereotype}»</text>);
    }
    parts.push(
        <text key="name" x={cx} y={y + 15} textAnchor="middle" {...textProps} fontWeight="bold" fontStyle={node.isAbstract ? 'italic' : 'normal'}>
            {node.label ?? node.name}
        </text>,
    );
    const memberLines = (members: UmlNode['attributes'], top: number) => members.map((m, i) => (
        <text key={`${top}-${i}`} x={n.x + CLASS.paddingX} y={top + CLASS.sectionPadding + (i + 1) * LINE_HEIGHT - 5} {...textProps}
            fontStyle={m.isAbstract ? 'italic' : 'normal'} textDecoration={m.isStatic ? 'underline' : undefined}>
            {m.text}
        </text>
    ));
    return (
        <g>
            <rect x={n.x} y={n.y} width={n.width} height={n.height} fill={COLORS.classBody} stroke={s.stroke} strokeWidth={s.width} />
            <rect x={n.x} y={n.y} width={n.width} height={header} fill={fill} stroke={s.stroke} strokeWidth={s.width} />
            {parts}
            {memberLines(node.attributes, n.y + header)}
            {showOps && <line x1={n.x} y1={n.y + header + attrH} x2={n.x + n.width} y2={n.y + header + attrH} stroke={s.stroke} strokeWidth={s.width} />}
            {showOps && memberLines(node.operations, n.y + header + attrH)}
        </g>
    );
}

function PackageShape({ n, selected, showStatus }: NodeProps) {
    const s = strokeFor(n.node.status, selected, showStatus);
    const label = n.node.label ?? n.node.name;
    const tabW = Math.min(n.width, Math.max(70, label.length * 8 + 24));
    return (
        <g>
            <rect x={n.x} y={n.y} width={tabW} height={22} fill={COLORS.package} stroke={s.stroke} strokeWidth={s.width} />
            <rect x={n.x} y={n.y + 22} width={n.width} height={n.height - 22} fill={COLORS.package} stroke={s.stroke} strokeWidth={s.width} />
            <text x={n.x + 10} y={n.y + 16} {...textProps} fontWeight="bold">{label}</text>
        </g>
    );
}

function SystemShape({ n }: NodeProps) {
    return (
        <g>
            <rect x={n.x} y={n.y} width={n.width} height={n.height} fill={COLORS.system} stroke={COLORS.stroke} strokeWidth={1.4} />
            <text x={n.x + n.width / 2} y={n.y + 26} textAnchor="middle" {...textProps} fontWeight="bold">{n.node.label}</text>
        </g>
    );
}

export function StickFigure({ cx, y, stroke, width }: { cx: number; y: number; stroke: string; width: number }) {
    return (
        <g stroke={stroke} strokeWidth={width} fill="none">
            <circle cx={cx} cy={y + 9} r={8} fill="#ffffff" />
            <line x1={cx} y1={y + 17} x2={cx} y2={y + 36} />
            <line x1={cx - 15} y1={y + 23} x2={cx + 15} y2={y + 23} />
            <line x1={cx} y1={y + 36} x2={cx - 12} y2={y + 52} />
            <line x1={cx} y1={y + 36} x2={cx + 12} y2={y + 52} />
        </g>
    );
}

function ActorShape({ n, selected, showStatus }: NodeProps) {
    const s = strokeFor(n.node.status, selected, showStatus);
    const cx = n.x + n.width / 2;
    return (
        <g>
            <rect x={n.x} y={n.y} width={n.width} height={n.height} fill="transparent" stroke="none" />
            <StickFigure cx={cx} y={n.y} stroke={s.stroke} width={s.width + 0.2} />
            {n.lines.map((l, i) => (
                <text key={i} x={cx} y={n.y + 54 + 16 + i * 16} textAnchor="middle" {...textProps}>{l}</text>
            ))}
        </g>
    );
}

function CenteredLines({ lines, cx, cy, bold }: { lines: string[]; cx: number; cy: number; bold?: boolean }) {
    const top = cy - (lines.length * LINE_HEIGHT) / 2;
    return (
        <>
            {lines.map((l, i) => (
                <text key={i} x={cx} y={top + (i + 1) * LINE_HEIGHT - 5} textAnchor="middle" {...textProps} fontWeight={bold ? 'bold' : 'normal'}>{l}</text>
            ))}
        </>
    );
}

function UseCaseShape({ n, selected, showStatus }: NodeProps) {
    const s = strokeFor(n.node.status, selected, showStatus);
    const cx = n.x + n.width / 2, cy = n.y + n.height / 2;
    return (
        <g>
            <ellipse cx={cx} cy={cy} rx={n.width / 2} ry={n.height / 2} fill={COLORS.usecase} stroke={s.stroke} strokeWidth={s.width} />
            <CenteredLines lines={n.lines} cx={cx} cy={cy} />
        </g>
    );
}

function ActivityShape({ n, selected, showStatus }: NodeProps) {
    const s = strokeFor(n.node.status, selected, showStatus);
    const cx = n.x + n.width / 2, cy = n.y + n.height / 2;
    switch (n.node.kind) {
        case 'start':
            return <circle cx={cx} cy={cy} r={n.width / 2} fill={selected ? COLORS.selected : COLORS.stroke} stroke={s.stroke} strokeWidth={s.width} />;
        case 'end':
            return (
                <g>
                    <circle cx={cx} cy={cy} r={n.width / 2} fill="#ffffff" stroke={s.stroke} strokeWidth={s.width + 0.4} />
                    <circle cx={cx} cy={cy} r={n.width / 2 - 5} fill={selected ? COLORS.selected : COLORS.stroke} />
                </g>
            );
        case 'action':
            return (
                <g>
                    <rect x={n.x} y={n.y} width={n.width} height={n.height} rx={12} ry={12} fill={COLORS.action} stroke={s.stroke} strokeWidth={s.width} />
                    <CenteredLines lines={n.lines} cx={cx} cy={cy} />
                </g>
            );
        case 'decision': case 'merge':
            return (
                <g>
                    <polygon points={`${cx},${n.y} ${n.x + n.width},${cy} ${cx},${n.y + n.height} ${n.x},${cy}`} fill="#ffffff" stroke={s.stroke} strokeWidth={s.width} />
                    {n.lines.length > 0 && <CenteredLines lines={n.lines} cx={cx} cy={cy} />}
                </g>
            );
        case 'fork': case 'join':
            return <rect x={n.x} y={n.y} width={n.width} height={n.height} rx={2} fill={selected ? COLORS.selected : COLORS.stroke} stroke={s.stroke} strokeWidth={showStatus && n.node.status ? s.width : 0} />;
        default:
            return null;
    }
}

function NodeView(props: NodeProps) {
    switch (props.n.node.kind) {
        case 'class': case 'interface': case 'enum': return <ClassShape {...props} />;
        case 'package': return <PackageShape {...props} />;
        case 'system': return <SystemShape {...props} />;
        case 'actor': return <ActorShape {...props} />;
        case 'usecase': return <UseCaseShape {...props} />;
        default: return <ActivityShape {...props} />;
    }
}

// ---------------------------------------------------------------------------
// Ребра
// ---------------------------------------------------------------------------
function pathOf(points: Point[]): string {
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/** Позиція підпису кратності біля кінця лінії. */
function endLabelPosition(a: Point, b: Point): { x: number; y: number; anchor: 'start' | 'end' | 'middle' } {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const along = 16, side = 10;
    const x = a.x + ux * along - uy * side;
    const y = a.y + uy * along + ux * side;
    const anchor = Math.abs(uy) > Math.abs(ux) ? (ux <= 0 && -uy < 0 ? 'end' : 'start') : 'middle';
    return { x, y: y + 4, anchor };
}

function EdgeView({ e, p, selected, showStatus, onSelect }: { e: LayoutEdge; p: string; selected: boolean; showStatus: boolean; onSelect?: (id: string) => void }) {
    if (e.points.length < 2) return null;
    const { edge } = e;
    const s = strokeFor(edge.status, selected, showStatus);
    const m = markersFor(edge.kind, p);
    const d = pathOf(e.points);
    const first = e.points[0], second = e.points[1];
    const last = e.points[e.points.length - 1], beforeLast = e.points[e.points.length - 2];
    const text = e.label?.text ?? edgeLabelText(edge);
    return (
        <g data-id={edge.id} onMouseDown={onSelect ? ev => { ev.stopPropagation(); onSelect(edge.id); } : undefined} style={onSelect ? { cursor: 'pointer' } : undefined}>
            {onSelect && <path d={d} fill="none" stroke="transparent" strokeWidth={10} />}
            <path d={d} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={isDashed(edge.kind) ? '6 4' : undefined}
                markerStart={m.start} markerEnd={m.end} strokeLinejoin="round" />
            {e.label && text && (
                <g>
                    <rect x={e.label.x} y={e.label.y} width={e.label.width} height={e.label.height} fill="#ffffff" fillOpacity={0.85} />
                    <text x={e.label.x + e.label.width / 2} y={e.label.y + e.label.height - 4} textAnchor="middle" {...textProps} fontSize={12} fill={COLORS.muted}>{text}</text>
                </g>
            )}
            {edge.sourceMult && (() => {
                const pos = endLabelPosition(first, second);
                return <text x={pos.x} y={pos.y} textAnchor={pos.anchor} {...textProps} fontSize={12}>{edge.sourceMult}</text>;
            })()}
            {edge.targetMult && (() => {
                const pos = endLabelPosition(last, beforeLast);
                return <text x={pos.x} y={pos.y} textAnchor={pos.anchor} {...textProps} fontSize={12}>{edge.targetMult}</text>;
            })()}
        </g>
    );
}

// ---------------------------------------------------------------------------
// Діаграма послідовності
// ---------------------------------------------------------------------------
function ParticipantHead({ part, top, headerHeight, selected, showStatus }: { part: SeqParticipant; top: number; headerHeight: number; selected: boolean; showStatus: boolean }) {
    const s = strokeFor(part.node.status, selected, showStatus);
    const y = top + headerHeight - part.height;
    const x = part.x - part.width / 2;
    if (part.node.kind === 'actor') {
        return (
            <g>
                <rect x={x} y={y} width={part.width} height={part.height} fill="transparent" />
                <StickFigure cx={part.x} y={y} stroke={s.stroke} width={s.width + 0.2} />
                {part.lines.map((l, i) => <text key={i} x={part.x} y={y + 70 + i * 16} textAnchor="middle" {...textProps}>{l}</text>)}
            </g>
        );
    }
    if (part.node.kind === 'database') {
        const ry = 7;
        return (
            <g>
                <path d={`M${x},${y + ry} L${x},${y + part.height - ry} A${part.width / 2},${ry} 0 0 0 ${x + part.width},${y + part.height - ry} L${x + part.width},${y + ry}`}
                    fill={COLORS.participant} stroke={s.stroke} strokeWidth={s.width} />
                <ellipse cx={part.x} cy={y + ry} rx={part.width / 2} ry={ry} fill={COLORS.participant} stroke={s.stroke} strokeWidth={s.width} />
                <text x={part.x} y={y + part.height / 2 + 9} textAnchor="middle" {...textProps}>{part.lines[0]}</text>
            </g>
        );
    }
    return (
        <g>
            <rect x={x} y={y} width={part.width} height={part.height} fill={COLORS.participant} stroke={s.stroke} strokeWidth={s.width} />
            <text x={part.x} y={y + part.height / 2 + 5} textAnchor="middle" {...textProps} fontWeight="bold"
                textDecoration={part.node.kind === 'object' ? 'underline' : undefined}>{part.lines[0]}</text>
        </g>
    );
}

function MessageView({ m, p, selected, showStatus, onSelect }: { m: SeqMessage; p: string; selected: boolean; showStatus: boolean; onSelect?: (id: string) => void }) {
    const s = strokeFor(m.edge.status, selected, showStatus);
    const mk = markersFor(m.edge.kind, p);
    const dashed = isDashed(m.edge.kind) ? '6 4' : undefined;
    const handler = onSelect ? { onMouseDown: (ev: React.MouseEvent) => { ev.stopPropagation(); onSelect(m.id); }, style: { cursor: 'pointer' } } : {};
    if (m.self) {
        const d = `M${m.x1},${m.y} L${m.x1 + 36},${m.y} L${m.x1 + 36},${m.y + 24} L${m.x1 + 2},${m.y + 24}`;
        return (
            <g {...handler}>
                {onSelect && <path d={d} fill="none" stroke="transparent" strokeWidth={10} />}
                <path d={d} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={dashed} markerEnd={mk.end} />
                {m.label && <text x={m.x1 + 44} y={m.y + 16} {...textProps} fontSize={12}>{m.label}</text>}
            </g>
        );
    }
    const dir = m.x2 > m.x1 ? 1 : -1;
    const d = `M${m.x1},${m.y} L${m.x2 - dir * 1},${m.y}`;
    return (
        <g {...handler}>
            {onSelect && <path d={d} fill="none" stroke="transparent" strokeWidth={10} />}
            <path d={d} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={dashed} markerEnd={mk.end} />
            {m.label && <text x={(m.x1 + m.x2) / 2} y={m.y - 6} textAnchor="middle" {...textProps} fontSize={12}>{m.label}</text>}
        </g>
    );
}

function FragmentView({ f }: { f: SeqFragment }) {
    const label = f.fragment.kind;
    const w = label.length * 8 + 18;
    return (
        <g>
            <rect x={f.x} y={f.y} width={f.width} height={f.height} fill="none" stroke={COLORS.stroke} strokeWidth={1.1} />
            <path d={`M${f.x},${f.y} L${f.x + w},${f.y} L${f.x + w},${f.y + 12} L${f.x + w - 8},${f.y + 20} L${f.x},${f.y + 20} z`} fill="#f1f5f9" stroke={COLORS.stroke} strokeWidth={1.1} />
            <text x={f.x + 7} y={f.y + 15} {...textProps} fontSize={12} fontWeight="bold">{label}</text>
            {f.condition && <text x={f.x + w + 8} y={f.y + 15} {...textProps} fontSize={12} fill={COLORS.muted}>[{f.condition}]</text>}
            {f.separators.map((sep, i) => (
                <g key={i}>
                    <line x1={f.x} y1={sep.y} x2={f.x + f.width} y2={sep.y} stroke={COLORS.stroke} strokeWidth={1} strokeDasharray="6 4" />
                    {sep.condition && <text x={f.x + 8} y={sep.y + 15} {...textProps} fontSize={12} fill={COLORS.muted}>[{sep.condition}]</text>}
                </g>
            ))}
        </g>
    );
}

function SequenceView({ seq, p, selectedId, showStatus, onSelect }: { seq: SequenceLayout; p: string; selectedId?: string | null; showStatus: boolean; onSelect?: (id: string) => void }) {
    const lifelineTop = seq.top + seq.headerHeight;
    return (
        <g>
            {seq.participants.map(part => (
                <line key={`ll-${part.id}`} x1={part.x} y1={lifelineTop} x2={part.x} y2={seq.lifelineBottom} stroke={COLORS.muted} strokeWidth={1} strokeDasharray="5 5" />
            ))}
            {seq.fragments.map(f => <FragmentView key={f.id} f={f} />)}
            {seq.participants.map(part => (
                <g key={part.id} data-id={part.id} onMouseDown={onSelect ? ev => { ev.stopPropagation(); onSelect(part.id); } : undefined} style={onSelect ? { cursor: 'pointer' } : undefined}>
                    <ParticipantHead part={part} top={seq.top} headerHeight={seq.headerHeight} selected={selectedId === part.id} showStatus={showStatus} />
                </g>
            ))}
            {seq.messages.map(m => <MessageView key={m.id} m={m} p={p} selected={selectedId === m.id} showStatus={showStatus} onSelect={onSelect} />)}
        </g>
    );
}

// ---------------------------------------------------------------------------
// Діаграма загалом
// ---------------------------------------------------------------------------
export const DiagramSvg = memo(function DiagramSvg({ layout, idPrefix, selectedId, onSelect, showStatus = false, background, scale = 1, title }: DiagramSvgProps) {
    const width = Math.ceil(layout.width);
    const height = Math.ceil(layout.height);
    const containers = layout.nodes.filter(n => n.node.kind === 'package' || n.node.kind === 'system');
    const leaves = layout.nodes.filter(n => n.node.kind !== 'package' && n.node.kind !== 'system');
    const nodeGroup = (n: LayoutNode) => (
        <g key={n.id} data-id={n.id} onMouseDown={onSelect ? ev => { ev.stopPropagation(); onSelect(n.id); } : undefined} style={onSelect ? { cursor: 'pointer' } : undefined}>
            <NodeView n={n} selected={selectedId === n.id} showStatus={showStatus} />
        </g>
    );
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={width * scale} height={height * scale} viewBox={`0 0 ${width} ${height}`}
            fontFamily={FONT_FAMILY}>
            {title && <title>{title}</title>}
            <Markers p={idPrefix} />
            {background && <rect x={0} y={0} width={width} height={height} fill={background} />}
            {layout.sequence ? (
                <SequenceView seq={layout.sequence} p={idPrefix} selectedId={selectedId} showStatus={showStatus} onSelect={onSelect} />
            ) : (
                <>
                    {containers.map(nodeGroup)}
                    {leaves.map(nodeGroup)}
                    {layout.edges.map(e => <EdgeView key={e.id} e={e} p={idPrefix} selected={selectedId === e.id} showStatus={showStatus} onSelect={onSelect} />)}
                </>
            )}
        </svg>
    );
});
