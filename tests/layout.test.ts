import { describe, expect, it } from 'vitest';
import { analyzeDsl } from '../src/language/uml-analyzer';
import { layoutModel } from '../src/layout/layout-engine';
import { DEMO_DIAGRAMS } from '../src/model/samples';

describe('Layout Engine', () => {
    for (const sample of DEMO_DIAGRAMS) {
        it(`компонує «${sample.name}» без перекриття вузлів`, async () => {
            const { model } = await analyzeDsl(sample.source);
            const layout = await layoutModel(model!);
            expect(layout.width).toBeGreaterThan(100);
            expect(layout.height).toBeGreaterThan(100);
            if (sample.kind === 'sequenceDiagram') {
                expect(layout.sequence!.participants).toHaveLength(4);
                expect(layout.sequence!.messages).toHaveLength(9);
                expect(layout.sequence!.fragments).toHaveLength(2);
                return;
            }
            const leaves = layout.nodes.filter(n => n.node.kind !== 'system' && n.node.kind !== 'package');
            for (const a of leaves) for (const b of leaves) {
                if (a === b) continue;
                const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
                expect(overlap, `${a.id} / ${b.id}`).toBe(false);
            }
            for (const e of layout.edges) {
                expect(e.points.length).toBeGreaterThanOrEqual(2);
                // Кінці ребер лежать на межах відповідних вузлів (координати абсолютні)
                const src = layout.nodes.find(n => n.id === e.edge.source)!;
                const p = e.points[0];
                expect(p.x).toBeGreaterThanOrEqual(src.x - 1);
                expect(p.x).toBeLessThanOrEqual(src.x + src.width + 1);
                expect(p.y).toBeGreaterThanOrEqual(src.y - 1);
                expect(p.y).toBeLessThanOrEqual(src.y + src.height + 1);
            }
            if (sample.kind === 'useCaseDiagram') {
                const system = layout.nodes.find(n => n.node.kind === 'system')!;
                const order = layout.nodes.find(n => n.id === 'Order')!;
                expect(order.x).toBeGreaterThan(system.x);
                expect(order.x + order.width).toBeLessThan(system.x + system.width);
            }
        });
    }
});
