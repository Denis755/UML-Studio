import { describe, expect, it } from 'vitest';
import { analyzeDsl } from '../src/language/uml-analyzer';
import { DEMO_DIAGRAMS } from '../src/model/samples';
import { fuzzyScore, levenshtein, search } from '../src/search/search-engine';
import { detectDiagramKind, parseProjectFile, ProjectFileError, serializeProject } from '../src/storage/project-manager';
import { DEFAULT_PROJECT_SETTINGS, type DiagramRecord, type ProjectRecord } from '../src/storage/db';

describe('Search Engine', () => {
    it('нечіткий збіг: точний > префікс > підрядок > підпослідовність', () => {
        expect(fuzzyScore('shape', 'Shape')).toBe(1);
        expect(fuzzyScore('sha', 'Shape')).toBeGreaterThan(fuzzyScore('ape', 'Shape'));
        expect(fuzzyScore('ape', 'Shape')).toBeGreaterThan(fuzzyScore('sae', 'Shape'));
        expect(fuzzyScore('sae', 'Shape')).toBeGreaterThan(0);
        expect(fuzzyScore('xyz', 'Shape')).toBe(0);
    });
    it('враховує помилки друку (відстань Левенштейна)', () => {
        expect(levenshtein('circle', 'circel')).toBe(2);
        expect(fuzzyScore('rectagle', 'Rectangle')).toBeGreaterThan(0);
    });
    it('знаходить елементи в усіх діаграмах проєкту та фільтрує за типом', async () => {
        const diagrams = await Promise.all(DEMO_DIAGRAMS.map(async (d, i) => ({ id: String(i), name: d.name, model: (await analyzeDsl(d.source)).model })));
        const all = search('замовлення', diagrams);
        expect(all.length).toBeGreaterThanOrEqual(3);
        expect(new Set(all.map(r => r.diagramName)).size).toBeGreaterThanOrEqual(2);
        const onlyUseCases = search('замовлення', diagrams, 'usecase');
        expect(onlyUseCases.every(r => r.kind === 'usecase')).toBe(true);
        const byOperation = search('getInstance', diagrams);
        expect(byOperation[0]).toMatchObject({ elementId: 'Canvas', matchedField: 'operation' });
    });
});

describe('Project Manager: формат файлу проєкту', () => {
    const project: ProjectRecord = { id: 'p', name: 'Тест', createdAt: 0, updatedAt: 0, settings: DEFAULT_PROJECT_SETTINGS };
    const diagrams: DiagramRecord[] = DEMO_DIAGRAMS.map((d, i) => ({ id: String(i), projectId: 'p', name: d.name, kind: d.kind, source: d.source, order: i, createdAt: 0, updatedAt: 0 }));

    it('серіалізація та розбір зберігають усі діаграми', () => {
        const parsed = parseProjectFile(serializeProject(project, diagrams));
        expect(parsed.name).toBe('Тест');
        expect(parsed.diagrams.map(d => d.kind)).toEqual(DEMO_DIAGRAMS.map(d => d.kind));
        expect(parsed.diagrams[0].source).toBe(DEMO_DIAGRAMS[0].source);
    });
    it('відхиляє некоректні файли', () => {
        expect(() => parseProjectFile('не json')).toThrow(ProjectFileError);
        expect(() => parseProjectFile('{"format":"other"}')).toThrow(/не є проєктом/);
        expect(() => parseProjectFile('{"format":"uml-studio-project","version":99,"name":"x","diagrams":[]}')).toThrow(/версія/);
        expect(() => parseProjectFile('{"format":"uml-studio-project","version":1,"name":"x","diagrams":[{"name":"a","kind":"bad","source":""}]}')).toThrow(/№1/);
    });
    it('визначає тип діаграми з тексту .uml', () => {
        expect(detectDiagramKind('// коментар\nsequenceDiagram "x"')).toBe('sequenceDiagram');
        expect(detectDiagramKind('class A')).toBeUndefined();
    });
});
