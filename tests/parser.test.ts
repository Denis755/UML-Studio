import { describe, expect, it } from 'vitest';
import { analyzeDsl } from '../src/language/uml-analyzer';
import { DEMO_DIAGRAMS, EMPTY_TEMPLATES } from '../src/model/samples';

const codes = async (text: string) => (await analyzeDsl(text)).diagnostics.map(d => d.code);

describe('DSL Parser: демонстраційні діаграми', () => {
    for (const sample of DEMO_DIAGRAMS) {
        it(`${sample.name} розбирається без помилок`, async () => {
            const result = await analyzeDsl(sample.source);
            const errors = result.diagnostics.filter(d => d.severity !== 'info');
            expect(errors, JSON.stringify(errors, null, 2)).toEqual([]);
            expect(result.hasSyntaxErrors).toBe(false);
            expect(result.model?.kind).toBe(sample.kind);
            expect(result.model?.nodes.length).toBeGreaterThan(2);
        });
    }
    for (const [kind, text] of Object.entries(EMPTY_TEMPLATES)) {
        it(`шаблон ${kind} коректний`, async () => {
            const result = await analyzeDsl(text);
            expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
        });
    }
});

describe('DSL Parser: модель', () => {
    it('будує класи, члени й зв\'язки', async () => {
        const { model } = await analyzeDsl(`classDiagram
abstract class A { - x: int [0..1]
  + abstract f(a: int, b: List<String>): void }
class B extends A
A "1" *-- "*" B : parts`);
        expect(model!.nodes.map(n => n.id)).toEqual(['A', 'B']);
        expect(model!.nodes.map(n => n.stereotype)).toEqual(['abstract', undefined]);
        expect(model!.nodes[0].attributes[0].text).toBe('-x: int [0..1]');
        expect(model!.nodes[0].operations[0].text).toBe('+f(a: int, b: List<String>): void');
        expect(model!.edges.map(e => e.kind)).toEqual(['generalization', 'composition']);
        expect(model!.edges[1]).toMatchObject({ sourceMult: '1', targetMult: '*', label: 'parts' });
    });

    it('будує фрагменти діаграми послідовності', async () => {
        const { model } = await analyzeDsl(`sequenceDiagram
participant A
participant B
A -> B : f()
alt "x" { A -> B : g(1, "s") } else "y" { B --> A : h }`);
        expect(model!.edges.map(e => e.label)).toEqual(['f()', 'g(1, "s")', 'h']);
        expect(model!.fragments[0].sections).toEqual([
            { condition: 'x', firstMessage: 1, lastMessage: 1 },
            { condition: 'y', firstMessage: 2, lastMessage: 2 },
        ]);
    });
});

describe('Syntax Validator', () => {
    it('повідомляє про синтаксичну помилку з номером рядка', async () => {
        const result = await analyzeDsl('classDiagram\nclass A {\n  + f(: int\n}');
        expect(result.hasSyntaxErrors).toBe(true);
        const err = result.diagnostics.find(d => d.source === 'syntax')!;
        expect(err.range.startLine).toBe(3);
        expect(err.message).toMatch(/Очікувалося|Неочікуваний/);
    });
    it('повідомляє про неприпустимий символ', async () => {
        const result = await analyzeDsl('classDiagram\nclass A § ');
        expect(result.diagnostics.some(d => d.code === 'LEX')).toBe(true);
    });
    it('вимагає тип діаграми в першому рядку', async () => {
        const result = await analyzeDsl('class A');
        expect(result.hasSyntaxErrors).toBe(true);
    });
});

describe('Semantic Validator: загальні правила', () => {
    it('UML-GEN-01: елемент не того типу діаграми', async () => {
        expect(await codes('classDiagram\nactor X')).toContain('UML-GEN-01');
    });
    it('UML-GEN-02: повторне оголошення', async () => {
        expect(await codes('classDiagram\nclass A\nclass A')).toContain('UML-GEN-02');
    });
    it('UML-GEN-03: недопустима стрілка', async () => {
        expect(await codes('useCaseDiagram\nactor A\nusecase U\nA *-- U')).toContain('UML-GEN-03');
    });
    it('UML-GEN-04: неоголошений елемент', async () => {
        expect(await codes('classDiagram\nclass A\nA --> B')).toContain('UML-GEN-04');
    });
    it('UML-GEN-07: некоректна кратність', async () => {
        expect(await codes('classDiagram\nclass A\nclass B\nA "5..2" -- "x" B')).toEqual(['UML-GEN-07', 'UML-GEN-07']);
    });
});

describe('Semantic Validator: діаграма класів', () => {
    it('UML-CLS-03: клас наслідує інтерфейс', async () => {
        expect(await codes('classDiagram\ninterface I\nclass A extends I')).toContain('UML-CLS-03');
    });
    it('UML-CLS-05: реалізація класу', async () => {
        expect(await codes('classDiagram\nclass A\nclass B\nB ..|> A')).toContain('UML-CLS-05');
    });
    it('UML-CLS-10: циклічне наслідування', async () => {
        expect(await codes('classDiagram\nclass A extends C\nclass B extends A\nclass C extends B')).toContain('UML-CLS-10');
    });
    it('UML-CLS-12: повторний атрибут', async () => {
        expect(await codes('classDiagram\nclass A { x: int\n x: int }')).toContain('UML-CLS-12');
    });
    it('UML-CLS-14: абстрактна операція в неабстрактному класі', async () => {
        expect(await codes('classDiagram\nclass A { + abstract f(): void }')).toContain('UML-CLS-14');
    });
    it('UML-CLS-08: кратність цілого в композиції', async () => {
        expect(await codes('classDiagram\nclass A\nclass B\nA "*" *-- "1" B')).toContain('UML-CLS-08');
    });
});

describe('Semantic Validator: варіанти використання', () => {
    it('UML-UC-01: асоціація між акторами', async () => {
        expect(await codes('useCaseDiagram\nactor A\nactor B\nA -- B')).toContain('UML-UC-01');
    });
    it('UML-UC-05: include без підпису', async () => {
        expect(await codes('useCaseDiagram\nactor A\nusecase U\nusecase V\nA -- U\nU ..> V')).toContain('UML-UC-05');
    });
    it('UML-UC-06: варіант без актора', async () => {
        expect(await codes('useCaseDiagram\nactor A\nusecase U')).toContain('UML-UC-06');
    });
});

describe('Semantic Validator: послідовність і діяльність', () => {
    it('UML-SEQ-06: else не в alt', async () => {
        expect(await codes('sequenceDiagram\nparticipant A\nparticipant B\nloop "x" { A -> B : f } else { B --> A : r }')).toContain('UML-SEQ-06');
    });
    it('UML-ACT-01: відсутній початковий вузол', async () => {
        expect(await codes('activityDiagram\naction A\nend E\nA -> E')).toContain('UML-ACT-01');
    });
    it('UML-ACT-07/13: рішення з одним виходом і недосяжний вузол', async () => {
        const c = await codes('activityDiagram\nstart S\ndecision D\naction X\nend E\nS -> D\nD -> E : "так"');
        expect(c).toContain('UML-ACT-07');
        expect(c).toContain('UML-ACT-13');
    });
});

describe('DSL Parser: стереотипи', () => {
    it('поєднує «abstract» із заданим стереотипом', async () => {
        const { model } = await analyzeDsl('classDiagram\nabstract class A <<entity>>\ninterface I\nenum E { X }');
        expect(model!.nodes.map(n => n.stereotype)).toEqual(['abstract, entity', 'interface', 'enumeration']);
    });
});
