import { describe, expect, it } from 'vitest';
import { computeCompletions, type KnownElement } from '../src/editor/completion';

const classes: KnownElement[] = [
    { name: 'Shape', kind: 'class' },
    { name: 'Drawable', kind: 'interface' },
    { name: 'Color', kind: 'enum' },
];
const labels = (text: string, kind: Parameters<typeof computeCompletions>[1] = 'classDiagram', elements = classes) =>
    computeCompletions(text, kind, elements).suggestions.map(s => s.label);

describe('Контекстне автодоповнення', () => {
    it('на початку тексту пропонує лише типи діаграм', () => {
        expect(labels('')).toEqual(['classDiagram', 'useCaseDiagram', 'sequenceDiagram', 'activityDiagram']);
        expect(labels('// коментар\ncla')).toContain('classDiagram');
    });

    it('на початку оператора — оголошення та імена елементів', () => {
        const l = labels('classDiagram\n\n');
        expect(l).toEqual(expect.arrayContaining(['class', 'interface', 'enum', 'Shape']));
        expect(l).not.toContain('actor');
    });

    it('у тілі класу — лише члени класу, без оголошень', () => {
        const l = labels('classDiagram\nclass A {\n    ');
        expect(l).toEqual(expect.arrayContaining(['атрибут', 'операція', 'static', 'abstract']));
        expect(l).not.toContain('class');
        expect(l).not.toContain('Shape');
    });

    it('після видимості не дублює її в сніпеті', () => {
        const r = computeCompletions('classDiagram\nclass A {\n    - ', 'classDiagram', classes);
        expect(r.suggestions.find(s => s.label === 'атрибут')!.insert.startsWith('-')).toBe(false);
    });

    it('після «:» у члені класу — типи', () => {
        const l = labels('classDiagram\nclass A {\n    - x: ');
        expect(l).toEqual(expect.arrayContaining(['Shape', 'Drawable', 'int', 'String']));
        expect(labels('classDiagram\nclass A {\n    + f(a: in')).toContain('int');
    });

    it('в імені параметра та в переліку нічого не пропонує', () => {
        expect(labels('classDiagram\nclass A {\n    + f(')).toEqual([]);
        expect(labels('classDiagram\nenum E { ')).toEqual([]);
        expect(labels('classDiagram\nclass A {\n    - na')).toEqual([]);
    });

    it('extends / implements пропонують відповідні класифікатори', () => {
        expect(labels('classDiagram\nclass A extends ')).toEqual(['Shape']);
        expect(labels('classDiagram\nclass A implements ')).toEqual(['Drawable']);
        expect(labels('classDiagram\nclass A ')).toEqual(['extends', 'implements']);
    });

    it('після імені елемента — стрілки, після стрілки — імена', () => {
        expect(labels('classDiagram\nShape ')).toEqual(['--|>', '..|>', '-->', '--', '..>', '*--', 'o--']);
        const partial = computeCompletions('classDiagram\nShape --', 'classDiagram', classes);
        expect(partial.partial).toBe('--');
        expect(partial.suggestions.length).toBe(7);
        expect(labels('classDiagram\nShape "1" *-- "0..*" ')).toEqual(['Shape', 'Drawable', 'Color']);
        expect(labels('classDiagram\nUnknown ')).toEqual([]);
    });

    it('у рядку та коментарі нічого не пропонує', () => {
        expect(labels('classDiagram\nclass A "Наз')).toEqual([]);
        expect(labels('classDiagram\n// cla')).toEqual([]);
        expect(labels('classDiagram\n/* \n cla')).toEqual([]);
    });

    it('у межі системи — лише варіанти використання, після «..> X :» — include/extend', () => {
        const ucs: KnownElement[] = [{ name: 'Order', kind: 'usecase' }, { name: 'Pay', kind: 'usecase' }];
        const inSystem = labels('useCaseDiagram\nsystem "S" {\n    ', 'useCaseDiagram', ucs);
        expect(inSystem).toContain('usecase');
        expect(inSystem).not.toContain('actor');
        expect(labels('useCaseDiagram\nOrder ..> Pay : ', 'useCaseDiagram', ucs)).toEqual(['include', 'extend']);
    });

    it('у фрагменті послідовності — фрагменти й учасники', () => {
        const parts: KnownElement[] = [{ name: 'User', kind: 'actor' }, { name: 'UI', kind: 'participant' }];
        const l = labels('sequenceDiagram\nalt "x" {\n    ', 'sequenceDiagram', parts);
        expect(l).toEqual(expect.arrayContaining(['loop', 'User', 'UI']));
        expect(l).not.toContain('participant');
        expect(labels('sequenceDiagram\nUser -> UI : ', 'sequenceDiagram', parts)).toEqual([]);
    });
});
