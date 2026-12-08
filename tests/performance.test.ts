/**
 * Навантажувальне тестування: час аналізу (парсинг + валідація + побудова моделі)
 * та компонування діаграм різного розміру. Нефункціональна вимога: складні операції
 * (компонування, перевірка коректності) — не довше 5 с для діаграм середнього розміру.
 */
import { describe, expect, it } from 'vitest';
import { analyzeDsl } from '../src/language/uml-analyzer';
import { layoutModel } from '../src/layout/layout-engine';

/** Діаграма класів із n класами: ієрархії наслідування, асоціації й композиції. */
export function classDiagram(n: number): string {
    const lines = ['classDiagram "Навантаження"'];
    for (let i = 0; i < n; i++) {
        const parent = i > 0 && i % 4 !== 0 ? ` extends C${i - (i % 4)}` : '';
        lines.push(`class C${i}${parent} {\n    - id${i}: int\n    - name${i}: String\n    + op${i}(a: int, b: String): void\n}`);
    }
    for (let i = 4; i < n; i += 4) lines.push(`C${i - 4} "1" *-- "0..*" C${i} : part${i}`);
    for (let i = 1; i + 6 < n; i += 5) lines.push(`C${i} --> C${i + 6}`);
    return lines.join('\n');
}

function sequenceDiagram(n: number): string {
    const lines = ['sequenceDiagram "Навантаження"'];
    const parts = Math.max(2, Math.round(n / 10));
    for (let i = 0; i < parts; i++) lines.push(`participant P${i}`);
    for (let i = 0; i < n; i++) lines.push(`P${i % parts} -> P${(i + 1) % parts} : m${i}(x)`, `P${(i + 1) % parts} --> P${i % parts} : r${i}`);
    return lines.join('\n');
}

function activityDiagram(n: number): string {
    const lines = ['activityDiagram "Навантаження"', 'start S'];
    for (let i = 0; i < n; i++) lines.push(`action A${i} "Дія ${i}"`);
    lines.push('end E', `S -> A0`);
    for (let i = 0; i + 1 < n; i++) lines.push(`A${i} -> A${i + 1}`);
    lines.push(`A${n - 1} -> E`);
    return lines.join('\n');
}

async function measure(text: string): Promise<{ analysis: number; layout: number; nodes: number; edges: number; errors: number }> {
    let best = { analysis: Infinity, layout: Infinity, nodes: 0, edges: 0, errors: 0 };
    for (let run = 0; run < 3; run++) {
        const t0 = performance.now();
        const result = await analyzeDsl(text);
        const t1 = performance.now();
        await layoutModel(result.model!);
        const t2 = performance.now();
        if (t1 - t0 + t2 - t1 < best.analysis + best.layout) {
            best = {
                analysis: t1 - t0, layout: t2 - t1, nodes: result.model!.nodes.length, edges: result.model!.edges.length,
                errors: result.diagnostics.filter(d => d.severity === 'error').length,
            };
        }
    }
    return best;
}

describe('Продуктивність аналізу й компонування', () => {
    const rows: string[] = [];
    const cases: [string, number, (n: number) => string][] = [
        ['класів', 10, classDiagram], ['класів', 25, classDiagram], ['класів', 50, classDiagram],
        ['класів', 100, classDiagram], ['класів', 200, classDiagram],
        ['послідовності', 100, sequenceDiagram], ['діяльності', 100, activityDiagram],
    ];
    for (const [kind, n, gen] of cases) {
        it(`діаграма ${kind}, n = ${n}`, async () => {
            const m = await measure(gen(n));
            rows.push(`${kind};${n};${m.nodes};${m.edges};${m.analysis.toFixed(0)};${m.layout.toFixed(0)};${(m.analysis + m.layout).toFixed(0)}`);
            expect(m.errors).toBe(0);
            // Діаграма середнього розміру (до 50 елементів) — не довше 5 с
            if (n <= 50) expect(m.analysis + m.layout).toBeLessThan(5000);
        }, 120_000);
    }
    it('звіт', () => {
        console.log(['тип;n;вузлів;зв\'язків;аналіз, мс;компонування, мс;разом, мс', ...rows].join('\n'));
    });
});
