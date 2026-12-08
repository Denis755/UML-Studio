/**
 * Контрольний приклад: побудова діаграми класів предметної області «Бібліотека»
 * з усіма розгалуженнями (автодоповнення, семантична та синтаксична помилки,
 * виправлення, експорт). Запуск зі знімками екрана для пояснювальної записки:
 *   UML_STUDIO_SCREENSHOTS=1 npx playwright test control-example
 * Знімки зберігаються в каталог screenshots/.
 */
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { activeSource, launchApp, savedFiles, stubFilePickers, type Launched } from './app';

const SHOTS = process.env.UML_STUDIO_SCREENSHOTS ? path.resolve('screenshots') : undefined;

export const LIBRARY = `classDiagram "Бібліотека"

abstract class Publication {
    # title: String
    # year: int
    + abstract getInfo(): String
}

class Book extends Publication {
    - isbn: String
    - pages: int
    + getInfo(): String
}

class Magazine extends Publication {
    - issue: int
    + getInfo(): String
}

class Author {
    - name: String
}

class Reader {
    - cardNumber: String
    + borrow(p: Publication): Loan
}

class Loan {
    - issueDate: Date
    - dueDate: Date
    + isOverdue(): boolean
}

enum LoanStatus { ACTIVE, RETURNED, OVERDUE }

interface Searchable {
    + search(query: String): List<Publication>
}

class Catalog implements Searchable {
    + search(query: String): List<Publication>
}

Catalog "1" o-- "0..*" Publication : items
Book "0..*" -- "1..*" Author : authors
Reader "1" -- "0..*" Loan : loans
Loan --> Publication
Loan --> LoanStatus
`;

let ctx: Launched;
test.afterEach(async () => { await ctx?.app.close(); });

test('КП: діаграма класів «Бібліотека» від створення проєкту до експорту', async () => {
    test.setTimeout(120_000);
    ctx = await launchApp();
    const { app, page } = ctx;
    // Фіксований розмір вікна для однакових ілюстрацій
    await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows()[0];
        w.unmaximize();
        w.setSize(1440, 860);
        w.center();
    });
    await page.waitForTimeout(500);
    const shot = async (name: string, keepToasts = false) => {
        if (!SHOTS) return;
        fs.mkdirSync(SHOTS, { recursive: true });
        if (!keepToasts) {
            await page.evaluate(() => {
                const s = window.__UML_STUDIO__!.getState();
                s.toasts.forEach(t => s.dismissToast(t.id));
                s.select(null);
            });
        }
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
    };

    // Крок 1. Створення проєкту
    await page.locator('.menu-title', { hasText: 'Файл' }).click();
    await page.locator('.menu-dropdown button', { hasText: 'Новий проєкт' }).click();
    await page.locator('.modal .field input').fill('Бібліотека');
    await shot('kp-01-new-project');
    await page.locator('.modal .btn-primary', { hasText: 'Створити' }).click();
    await expect(page.locator('.tree-project-name')).toHaveText('Бібліотека');
    await expect(page.locator('.tree-empty')).toBeVisible();

    // Крок 2. Створення діаграми класів
    await page.keyboard.press('Control+n');
    await page.locator('.kind-card', { hasText: 'Діаграма класів' }).click();
    await page.locator('.modal input').fill('Модель бібліотеки');
    await shot('kp-02-new-diagram');
    await page.locator('.modal .btn-primary', { hasText: 'Створити' }).click();
    await expect(page.locator('.tree-item.active')).toContainText('Модель бібліотеки');

    // Крок 3. Введення текстового опису (замість шаблону) — вставка з буфера обміну
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), LIBRARY);
    await page.locator('.monaco-editor .view-lines').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+v');
    await expect(page.locator('.canvas-content svg g[data-id="Catalog"]')).toBeVisible();
    await expect(page.locator('.problems-ok')).toBeVisible();
    await expect(page.locator('.statusbar')).toContainText('Елементів: 9');
    await page.locator('.canvas-controls button[title^="Вписати"]').click();

    // Крок 4. Автодоповнення в тілі класу Author
    await page.locator('.monaco-editor .view-lines').click();
    await page.keyboard.press('Control+Home');
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown'); // рядок 21: «- name: String»
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+Space');
    await expect(page.locator('.suggest-widget .monaco-list-row', { hasText: 'атрибут' })).toBeVisible();
    await expect(page.locator('.suggest-widget .monaco-list-row', { hasText: /^\s*class\b/ })).toHaveCount(0);
    // Усі пункти списку підказок видно повністю (останній не обрізано)
    const rows = page.locator('.suggest-widget .monaco-list-row');
    const listBox = (await page.locator('.suggest-widget .monaco-list').boundingBox())!;
    const lastBox = (await rows.nth((await rows.count()) - 1).boundingBox())!;
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(listBox.y + listBox.height + 1);
    await shot('kp-03-completion');
    await page.keyboard.press('Escape');
    await page.keyboard.insertText('- birthYear: int');
    await page.keyboard.press('Escape');
    await expect(page.locator('.canvas-content svg g[data-id="Author"]')).toContainText('birthYear');
    await page.locator('.canvas-controls button[title^="Вписати"]').click();
    await shot('kp-04-diagram');

    // Крок 5. Семантична помилка: клас наслідує інтерфейс
    const correct = await activeSource(page);
    await page.locator('.monaco-editor .view-lines').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('\nclass Ebook extends Searchable');
    const semantic = page.locator('.problem-error', { hasText: 'UML-CLS-03' });
    await expect(semantic).toBeVisible();
    await expect(page.locator('.tree-item.active .badge-error')).toHaveText('1');
    await shot('kp-05-semantic-error');

    // Виправлення: реалізація інтерфейсу замість наслідування
    for (let i = 0; i < 5 && (await activeSource(page)) !== correct; i++) {
        await page.keyboard.press('Control+z');
        await page.waitForTimeout(100);
    }
    await expect.poll(() => activeSource(page)).toBe(correct);
    await page.keyboard.insertText('\nclass Ebook extends Book implements Searchable {\n    + search(query: String): List<Publication>\n}');
    await expect(page.locator('.problems-ok')).toBeVisible();
    await expect(page.locator('.canvas-content svg g[data-id="Ebook"]')).toBeVisible();

    // Крок 6. Синтаксична помилка: незавершений зв'язок
    await page.keyboard.insertText('\nReader --');
    await expect(page.locator('.canvas-banner')).toContainText('Діаграму не оновлено');
    await expect(page.locator('.problem-error').first()).toContainText('Синтаксична помилка');
    await page.keyboard.press('Escape');
    await shot('kp-06-syntax-error');
    await page.keyboard.insertText(' Catalog');
    await expect(page.locator('.problems-ok')).toBeVisible();
    await expect(page.locator('.canvas-banner')).toHaveCount(0);

    // Крок 7. Експорт у PNG
    await stubFilePickers(page);
    await page.keyboard.press('Control+e');
    await expect(page.locator('.preview-box svg')).toBeVisible();
    await shot('kp-07-export');
    await page.waitForTimeout(100);
    await page.locator('.modal .btn-primary', { hasText: 'Експортувати' }).click();
    await expect(page.locator('.toast-success')).toContainText('Модель_бібліотеки.png');
    const [png] = await savedFiles(page);
    expect(png.head.slice(0, 4)).toEqual([0x89, 0x50, 0x4e, 0x47]);
    // Зберігаємо сам експортований файл для ілюстрації
    if (SHOTS && png.dataUrl) fs.writeFileSync(path.join(SHOTS, 'kp-08-exported.png'), Buffer.from(png.dataUrl.split(',')[1], 'base64'));

    // Крок 8. Збереження проєкту у файл
    await page.keyboard.press('Control+s');
    await expect(page.locator('.toast-success', { hasText: '.umlproj.json' })).toBeVisible();
    const files = await savedFiles(page);
    const project = JSON.parse(files[1].text!);
    expect(project.name).toBe('Бібліотека');
    expect(project.diagrams[0].source).toContain('class Ebook extends Book implements Searchable');
});
