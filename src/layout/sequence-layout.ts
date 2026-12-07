/**
 * Компонування діаграми послідовності.
 *
 * Учасники розташовуються в одному ряду в порядку оголошення, повідомлення —
 * згори вниз у порядку тексту. Відстань між сусідніми лініями життя
 * підбирається так, щоб вмістити підписи повідомлень між ними;
 * комбіновані фрагменти охоплюють учасників, задіяних у їхніх повідомленнях.
 */
import type { UmlEdge, UmlFragment, UmlModel, UmlNode } from '../model/uml-model';
import { ACTOR, measureText, wrapText } from './text-metrics';

export interface SeqParticipant {
    id: string;
    node: UmlNode;
    x: number;
    width: number;
    height: number;
    lines: string[];
}

export interface SeqMessage {
    id: string;
    edge: UmlEdge;
    y: number;
    x1: number;
    x2: number;
    self: boolean;
    label?: string;
}

export interface SeqFragment {
    id: string;
    fragment: UmlFragment;
    x: number;
    y: number;
    width: number;
    height: number;
    separators: { y: number; condition?: string }[];
    condition?: string;
}

export interface SequenceLayout {
    width: number;
    height: number;
    top: number;
    headerHeight: number;
    lifelineBottom: number;
    participants: SeqParticipant[];
    messages: SeqMessage[];
    fragments: SeqFragment[];
}

const PADDING = 30;
const MIN_GAP = 50;
const MESSAGE_STEP = 38;
const SELF_STEP = 52;
const FRAGMENT_HEADER = 30;
const FRAGMENT_SEPARATOR = 26;
const FRAGMENT_FOOTER = 14;
const SELF_WIDTH = 36;

function participantSize(node: UmlNode): { width: number; height: number; lines: string[] } {
    const text = node.label ?? node.name;
    if (node.kind === 'actor') {
        const lines = wrapText(text, 120);
        const w = Math.max(...lines.map(l => measureText(l)));
        return { width: Math.max(ACTOR.minWidth, w + 8), height: ACTOR.figureHeight + 6 + lines.length * 16, lines };
    }
    const lines = [text];
    const w = measureText(text, { bold: node.kind !== 'database' });
    if (node.kind === 'database') return { width: Math.max(80, w + 24), height: 56, lines };
    return { width: Math.max(90, w + 28), height: 40, lines };
}

export function layoutSequence(model: UmlModel): SequenceLayout {
    const participantsNodes = model.nodes.filter(n => n.kind === 'actor' || n.kind === 'participant' || n.kind === 'object' || n.kind === 'database');
    const index = new Map(participantsNodes.map((n, i) => [n.id, i]));
    const sizes = participantsNodes.map(participantSize);
    const headerHeight = Math.max(40, ...sizes.map(s => s.height));
    const messages = model.edges.filter(e => index.has(e.source) && index.has(e.target));

    // Мінімальні відстані між центрами сусідніх учасників
    const gaps: number[] = [];
    for (let i = 0; i < participantsNodes.length - 1; i++) {
        gaps.push(sizes[i].width / 2 + sizes[i + 1].width / 2 + MIN_GAP);
    }
    for (const m of messages) {
        const a = index.get(m.source)!, b = index.get(m.target)!;
        const labelWidth = m.label ? measureText(m.label, { size: 12 }) + 24 : 40;
        if (a === b) {
            if (a < gaps.length) gaps[a] = Math.max(gaps[a], SELF_WIDTH + labelWidth + 16);
            continue;
        }
        const lo = Math.min(a, b), hi = Math.max(a, b);
        const span = gaps.slice(lo, hi).reduce((s, g) => s + g, 0);
        if (span < labelWidth) {
            const extra = (labelWidth - span) / (hi - lo);
            for (let i = lo; i < hi; i++) gaps[i] += extra;
        }
    }

    const maxDepth = model.fragments.reduce((d, f) => Math.max(d, f.depth + 1), 0);
    const left = PADDING + maxDepth * 12 + 12;
    const xs: number[] = [];
    let x = left + (sizes[0]?.width ?? 0) / 2;
    participantsNodes.forEach((_, i) => {
        xs.push(x);
        x += gaps[i] ?? 0;
    });

    // Вертикальне розміщення повідомлень і меж фрагментів
    const top = PADDING;
    let y = top + headerHeight + 30;
    const fragmentBegin = new Map<string, number>();
    const fragmentEnd = new Map<string, number>();
    const separators = new Map<string, { y: number; condition?: string }[]>();
    const beginIndex = (f: UmlFragment) => f.sections[0].firstMessage;
    const endIndex = (f: UmlFragment) => Math.max(f.sections[f.sections.length - 1].lastMessage + 1, beginIndex(f));
    const byDepthAsc = [...model.fragments].sort((a, b) => a.depth - b.depth);
    const byDepthDesc = [...byDepthAsc].reverse();
    const result: SeqMessage[] = [];

    for (let k = 0; k <= messages.length; k++) {
        for (const f of byDepthDesc) {
            if (endIndex(f) === k && beginIndex(f) < k) { fragmentEnd.set(f.id, y - 10); y += FRAGMENT_FOOTER; }
        }
        for (const f of byDepthAsc) {
            if (beginIndex(f) === k) {
                fragmentBegin.set(f.id, y - 8);
                y += FRAGMENT_HEADER;
            }
            f.sections.forEach((s, si) => {
                if (si > 0 && s.firstMessage === k) {
                    const list = separators.get(f.id) ?? [];
                    list.push({ y: y - 10, condition: s.condition });
                    separators.set(f.id, list);
                    y += FRAGMENT_SEPARATOR;
                }
            });
        }
        for (const f of byDepthDesc) {
            if (endIndex(f) === k && beginIndex(f) === k) { fragmentEnd.set(f.id, y); y += FRAGMENT_FOOTER + 10; }
        }
        if (k === messages.length) break;
        const m = messages[k];
        const a = index.get(m.source)!, b = index.get(m.target)!;
        result.push({ id: m.id, edge: m, y, x1: xs[a], x2: xs[b], self: a === b, label: m.label });
        y += a === b ? SELF_STEP : MESSAGE_STEP;
    }

    // Горизонтальні межі фрагментів: учасники їхніх повідомлень + вкладені фрагменти
    const extents = new Map<string, { left: number; right: number }>();
    const allLeft = xs.length ? xs[0] : left, allRight = xs.length ? xs[xs.length - 1] : left + 100;
    for (const f of byDepthDesc) {
        const from = beginIndex(f), to = endIndex(f);
        let l = Infinity, r = -Infinity;
        for (let k = from; k < to; k++) {
            const m = result[k];
            if (!m) continue;
            l = Math.min(l, m.x1, m.x2);
            r = Math.max(r, m.x1, m.x2 + (m.self ? SELF_WIDTH + measureText(m.label ?? '', { size: 12 }) + 10 : 0));
        }
        if (!isFinite(l)) { l = allLeft; r = allRight; }
        const margin = 24 + (maxDepth - f.depth - 1) * 12;
        l -= margin; r += margin;
        for (const inner of model.fragments) {
            if (inner.depth === f.depth + 1 && beginIndex(inner) >= from && endIndex(inner) <= to) {
                const e = extents.get(inner.id);
                if (e) { l = Math.min(l, e.left - 12); r = Math.max(r, e.right + 12); }
            }
        }
        const header = measureText(f.kind, { bold: true, size: 12 }) + 24 + (f.sections[0].condition ? measureText(`[${f.sections[0].condition}]`, { size: 12 }) + 16 : 0);
        r = Math.max(r, l + header);
        extents.set(f.id, { left: l, right: r });
    }

    const fragments: SeqFragment[] = model.fragments.map(f => {
        const e = extents.get(f.id)!;
        const yTop = fragmentBegin.get(f.id) ?? y;
        const yBottom = fragmentEnd.get(f.id) ?? y;
        return {
            id: f.id, fragment: f, x: e.left, y: yTop, width: e.right - e.left, height: Math.max(yBottom - yTop, 30),
            separators: separators.get(f.id) ?? [], condition: f.sections[0].condition,
        };
    });

    const participants: SeqParticipant[] = participantsNodes.map((node, i) => ({
        id: node.id, node, x: xs[i], width: sizes[i].width, height: sizes[i].height, lines: sizes[i].lines,
    }));

    let width = (xs.length ? xs[xs.length - 1] + sizes[sizes.length - 1].width / 2 : left) + PADDING;
    for (const m of result) if (m.self) width = Math.max(width, m.x1 + SELF_WIDTH + measureText(m.label ?? '', { size: 12 }) + 20 + PADDING);
    for (const f of fragments) width = Math.max(width, f.x + f.width + PADDING);
    const lifelineBottom = y + 4;
    return {
        width, height: lifelineBottom + PADDING, top, headerHeight, lifelineBottom,
        participants, messages: result, fragments,
    };
}
