/**
 * Сценарій для ілюстрацій інструкції користувача (розділ 5 пояснювальної записки).
 * Перевіряє основні екрани програми; зі змінною UML_STUDIO_SCREENSHOTS=1
 * зберігає їхні знімки в каталог screenshots/.
 */
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launchApp, openDiagram, type Launched } from './app';

const SHOTS = process.env.UML_STUDIO_SCREENSHOTS ? path.resolve('screenshots') : undefined;

let ctx: Launched;
test.afterEach(async () => { await ctx?.app.close(); });

test('Інструкція користувача: основні екрани програми', async () => {
    test.setTimeout(120_000);
    ctx = await launchApp();
    const { app, page } = ctx;
    await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows()[0];
        w.unmaximize();
        w.setSize(1440, 860);
        w.center();
    });
    await page.waitForTimeout(500);
    const shot = async (name: string) => {
        if (!SHOTS) return;
        fs.mkdirSync(SHOTS, { recursive: true });
        await page.evaluate(() => {
            const s = window.__UML_STUDIO__!.getState();
            s.toasts.forEach(t => s.dismissToast(t.id));
        });
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
    };
    const fit = () => page.locator('.canvas-controls button[title^="Вписати"]').click();

    // Головне вікно з демонстраційним проєктом
    await fit();
    await shot('ug-01-main-window');

    // Головне меню
    await page.locator('.menu-title', { hasText: 'Файл' }).click();
    await expect(page.locator('.menu-dropdown')).toBeVisible();
    await shot('ug-02-menu');
    await page.keyboard.press('Escape');
    await page.locator('.canvas').click({ position: { x: 20, y: 20 } });

    // Вікно проєктів
    await page.locator('.menu-title', { hasText: 'Файл' }).click();
    await page.locator('.menu-dropdown button', { hasText: 'Відкрити проєкт…' }).first().click();
    await expect(page.locator('.project-table')).toBeVisible();
    await shot('ug-03-projects');
    await page.keyboard.press('Escape');

    // Контекстне меню діаграми та розгорнуте дерево елементів
    await page.locator('.tree-item', { hasText: 'Графічні фігури' }).locator('.tree-toggle').click();
    await page.locator('.tree-item', { hasText: 'Автентифікація' }).click({ button: 'right' });
    await expect(page.locator('.context-menu')).toBeVisible();
    await shot('ug-04-tree-menu');
    await page.keyboard.press('Escape');
    await page.locator('.canvas').click({ position: { x: 20, y: 20 } });

    // Інші типи діаграм
    for (const [name, file] of [['Інтернет-магазин', 'ug-05-usecase'], ['Автентифікація', 'ug-06-sequence'], ['Оформлення замовлення', 'ug-07-activity']] as const) {
        await openDiagram(page, name);
        await expect(page.locator('.canvas-content svg')).toBeVisible();
        await fit();
        await shot(file);
    }

    // Пошук елементів
    await page.keyboard.press('Control+Shift+F');
    await page.locator('.search-input input').fill('замовлення');
    await expect(page.locator('.search-results li').first()).toBeVisible();
    await shot('ug-08-search');
    await page.locator('.sidebar-tabs button', { hasText: 'Проєкт' }).click();

    // Довідка з мови DSL
    await page.keyboard.press('F1');
    await expect(page.locator('.help')).toBeVisible();
    await shot('ug-09-help');
    await page.keyboard.press('Escape');

    // Налаштування проєкту
    await page.locator('.menu-title', { hasText: 'Файл' }).click();
    await page.locator('.menu-dropdown button', { hasText: 'Налаштування' }).click();
    await expect(page.locator('.modal', { hasText: 'Налаштування проєкту' })).toBeVisible();
    await shot('ug-10-settings');
    await page.keyboard.press('Escape');
});
