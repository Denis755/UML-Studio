// Емуляція IndexedDB у середовищі Node.js — має бути імпортована до Dexie
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, getSetting, setSetting } from '../src/storage/db';
import * as pm from '../src/storage/project-manager';
import { EMPTY_TEMPLATES } from '../src/model/samples';

beforeEach(async () => {
    await db.transaction('rw', db.projects, db.diagrams, db.settings, async () => {
        await db.projects.clear();
        await db.diagrams.clear();
        await db.settings.clear();
    });
});

describe('Project Manager + IndexedDB', () => {
    it('створює демонстраційний проєкт із чотирма діаграмами', async () => {
        const id = await pm.createProject('Демо', true);
        const loaded = await pm.loadProject(id);
        expect(loaded!.project.name).toBe('Демо');
        expect(loaded!.diagrams.map(d => d.kind)).toEqual(['classDiagram', 'useCaseDiagram', 'sequenceDiagram', 'activityDiagram']);
        expect(await getSetting('lastProjectId')).toBe(id);
    });

    it('порожня назва проєкту замінюється типовою', async () => {
        const id = await pm.createProject('   ', false);
        expect((await pm.loadProject(id))!.project.name).toBe('Новий проєкт');
    });

    it('створює діаграму із шаблону, перейменовує й зберігає текст', async () => {
        const projectId = await pm.createProject('P', false);
        const d = await pm.createDiagram(projectId, 'activityDiagram', '');
        expect(d.name).toBe('Діаграма діяльності');
        expect(d.source).toBe(EMPTY_TEMPLATES.activityDiagram);
        await pm.renameDiagram(d.id, '  Процес  ');
        await pm.saveDiagramSource(d.id, 'activityDiagram\nstart S');
        const stored = await db.diagrams.get(d.id);
        expect(stored).toMatchObject({ name: 'Процес', source: 'activityDiagram\nstart S' });
    });

    it('дублює діаграму та перенумеровує порядок після видалення', async () => {
        const projectId = await pm.createProject('P', true);
        const [first] = (await pm.loadProject(projectId))!.diagrams;
        const copy = await pm.duplicateDiagram(first.id);
        expect(copy!.name).toBe(`${first.name} (копія)`);
        expect(copy!.order).toBe(4);
        await pm.deleteDiagram(first.id);
        const rest = (await pm.loadProject(projectId))!.diagrams;
        expect(rest.map(d => d.order)).toEqual([0, 1, 2, 3]);
        expect(rest.some(d => d.id === first.id)).toBe(false);
    });

    it('видалення проєкту видаляє і всі його діаграми (цілісність даних)', async () => {
        const keep = await pm.createProject('Залишити', true);
        const remove = await pm.createProject('Видалити', true);
        await pm.deleteProject(remove);
        expect(await db.diagrams.where('projectId').equals(remove).count()).toBe(0);
        expect(await db.diagrams.where('projectId').equals(keep).count()).toBe(4);
        expect((await pm.listProjects()).map(p => p.name)).toEqual(['Залишити']);
    });

    it('список проєктів відсортовано за датою зміни, з кількістю діаграм', async () => {
        const a = await pm.createProject('A', false);
        await new Promise(r => setTimeout(r, 5));
        await pm.createProject('B', true);
        await new Promise(r => setTimeout(r, 5));
        await pm.createDiagram(a, 'classDiagram', 'X');
        const list = await pm.listProjects();
        expect(list.map(p => [p.name, p.diagramCount])).toEqual([['A', 1], ['B', 4]]);
    });

    it('експорт у файл і повторний імпорт відтворюють проєкт', async () => {
        const id = await pm.createProject('Курсова', true);
        const loaded = (await pm.loadProject(id))!;
        await pm.saveDiagramView(loaded.diagrams[0].id, { zoom: 1.5, panX: 10, panY: 20 });
        const json = pm.serializeProject(loaded.project, (await pm.loadProject(id))!.diagrams);
        const importedId = await pm.importProject(json);
        expect(importedId).not.toBe(id);
        const imported = (await pm.loadProject(importedId))!;
        expect(imported.project.name).toBe('Курсова');
        expect(imported.diagrams.map(d => d.source)).toEqual(loaded.diagrams.map(d => d.source));
        expect(imported.diagrams[0].view).toEqual({ zoom: 1.5, panX: 10, panY: 20 });
    });

    it('імпорт некоректного файлу нічого не змінює в сховищі', async () => {
        await expect(pm.importProject('{"format":"uml-studio-project","version":1,"name":"x","diagrams":[{"kind":"bad"}]}')).rejects.toThrow(pm.ProjectFileError);
        expect(await db.projects.count()).toBe(0);
    });

    it('зберігає налаштування застосунку', async () => {
        await setSetting('lastDiagram:p1', 'd7');
        expect(await getSetting('lastDiagram:p1')).toBe('d7');
        expect(await getSetting('missing')).toBeUndefined();
    });
});
