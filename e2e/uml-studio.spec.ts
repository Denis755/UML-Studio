/**
 * Наскрізні тести UML Studio (настільна версія, Electron).
 * Кожен тест відтворює сценарій роботи користувача від запуску програми.
 */
import { expect, test } from '@playwright/test';
import { activeSource, appendText, launchApp, openDiagram, savedFiles, stubFilePickers, type Launched } from './app';

let ctx: Launched;

test.afterEach(async () => {
    await ctx?.app.close();
});

test('E2E-01: перший запуск створює демонстраційний проєкт з чотирма діаграмами', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await expect(page.locator('.tree-project-name')).toHaveText('Демонстраційний проєкт');
    await expect(page.locator('.tree-item')).toHaveCount(4);
    await expect(page.locator('.problems-ok')).toBeVisible();
    // Діаграма класів відображена: 8 класифікаторів і стереотип «abstract» над Shape
    await expect(page.locator('.canvas-content svg g[data-id="Shape"]')).toContainText('«abstract»');
    await expect(page.locator('.statusbar')).toContainText('Елементів: 8');
    for (const name of ['Інтернет-магазин', 'Автентифікація', 'Оформлення замовлення']) {
        await openDiagram(page, name);
        await expect(page.locator('.canvas-content svg')).toBeVisible();
        await expect(page.locator('.problems-ok')).toBeVisible();
    }
});

test('E2E-02: створення нової діаграми через діалог', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await page.keyboard.press('Control+n');
    await page.locator('.kind-card', { hasText: 'Діаграма послідовності' }).click();
    await page.locator('.modal input').fill('Вхід до системи');
    await page.locator('.modal .btn-primary', { hasText: 'Створити' }).click();
    await expect(page.locator('.tree-item')).toHaveCount(5);
    await expect(page.locator('.tree-item.active')).toContainText('Вхід до системи');
    expect(await activeSource(page)).toMatch(/^sequenceDiagram/);
    await expect(page.locator('.canvas-content svg')).toContainText('Застосунок');
    await expect(page.locator('.toast-success')).toContainText('створено');
});

test('E2E-03: зміна тексту автоматично оновлює діаграму', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await appendText(page, 'class Triangle extends Shape {\n- side: double');
    await expect(page.locator('.canvas-content svg g[data-id="Triangle"]')).toBeVisible();
    await expect(page.locator('.statusbar')).toContainText('Елементів: 9');
    await expect(page.locator('.statusbar')).toContainText('Зв\'язків: 8');
    await expect(page.locator('.status-save')).toHaveText('● Усі зміни збережено');
});

test('E2E-04: синтаксична помилка показується в панелі проблем, діаграма не ламається', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await appendText(page, 'class {');
    const problem = page.locator('.problem-error').first();
    await expect(problem).toContainText('Синтаксична помилка');
    await expect(page.locator('.canvas-banner')).toContainText('Діаграму не оновлено');
    // Остання коректна версія діаграми лишається на полотні
    await expect(page.locator('.canvas-content svg g[data-id="Shape"]')).toBeVisible();
});

test('E2E-05: семантична помилка позначається в тексті, дереві й на полотні; клік веде до рядка', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await appendText(page, 'Circle --|> Drawable');
    const problem = page.locator('.problem-error', { hasText: 'UML-CLS-03' });
    await expect(problem).toContainText('не може наслідувати інтерфейс');
    await expect(page.locator('.tree-item.active .badge-error')).toHaveText('1');
    await expect(page.locator('.monaco-editor .squiggly-error').first()).toBeVisible();
    await problem.click();
    await expect(page.locator('.statusbar')).toContainText('Рядок 50');
});

test('E2E-06: скасування та повторення змін', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    const original = await activeSource(page);
    await appendText(page, 'class Temp');
    await expect.poll(() => activeSource(page)).toContain('class Temp');
    await page.locator('.tool[title^="Скасувати"]').click();
    await page.locator('.tool[title^="Скасувати"]').click();
    await expect.poll(() => activeSource(page)).toBe(original);
    await page.locator('.tool[title^="Повторити"]').click();
    await page.locator('.tool[title^="Повторити"]').click();
    await expect.poll(() => activeSource(page)).toContain('class Temp');
});

test('E2E-07: клік по елементу на полотні переходить до його опису в тексті', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await page.locator('.canvas-content svg g[data-id="Rectangle"]').click();
    await expect(page.locator('.statusbar')).toContainText('Рядок 21');
    const selected = await page.evaluate(() => window.__UML_STUDIO__!.getState().selection?.elementId);
    expect(selected).toBe('Rectangle');
});

test('E2E-08: пошук елемента в усіх діаграмах проєкту', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await openDiagram(page, 'Автентифікація');
    await page.keyboard.press('Control+Shift+F');
    await page.locator('.search-input input').fill('getInstance');
    const result = page.locator('.search-results li').first();
    await expect(result).toContainText('Canvas');
    await expect(result).toContainText('Графічні фігури');
    await result.click();
    await expect(page.locator('.pane-header').first()).toContainText('Графічні фігури');
    await expect(page.locator('.statusbar')).toContainText('Рядок 37');
});

test('E2E-09: експорт діаграми у PNG і SVG', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await stubFilePickers(page);
    await page.keyboard.press('Control+e');
    await expect(page.locator('.preview-box svg')).toBeVisible();
    await page.locator('.modal .btn-primary', { hasText: 'Експортувати' }).click();
    await expect(page.locator('.toast-success')).toContainText('Графічні_фігури.png');

    await page.keyboard.press('Control+e');
    await page.locator('.format-card', { hasText: 'SVG' }).click();
    await page.locator('.segmented button', { hasText: 'Прозорий' }).click();
    await page.locator('.modal .btn-primary', { hasText: 'Експортувати' }).click();
    await expect(page.locator('.toast-success').last()).toContainText('Графічні_фігури.svg');

    const [png, svg] = await savedFiles(page);
    expect(png.type).toBe('image/png');
    expect(png.head.slice(0, 4)).toEqual([0x89, 0x50, 0x4e, 0x47]); // сигнатура PNG
    expect(png.size).toBeGreaterThan(10_000);
    // Зображення не порожнє: містить темні пікселі ліній і тексту діаграми
    const darkPixels = await page.evaluate(async (dataUrl) => {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const c = canvas.getContext('2d')!;
        c.drawImage(img, 0, 0);
        const d = c.getImageData(0, 0, img.width, img.height).data;
        let dark = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] < 100 && d[i + 1] < 100 && d[i + 2] < 100 && d[i + 3] > 0) dark++;
        return dark;
    }, png.dataUrl!);
    expect(darkPixels).toBeGreaterThan(5_000);
    expect(svg.type).toBe('image/svg+xml');
    expect(svg.text).toContain('<svg');
    expect(svg.text).toContain('Shape');
    expect(svg.text).not.toContain('fill="#ffffff" x="0"'); // прозорий фон — без білого прямокутника
});

test('E2E-10: збереження проєкту у файл і відкриття з файлу', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await stubFilePickers(page);
    await page.keyboard.press('Control+s');
    await expect(page.locator('.toast-success')).toContainText('.umlproj.json');
    const [file] = await savedFiles(page);
    const project = JSON.parse(file.text!);
    expect(project.format).toBe('uml-studio-project');
    expect(project.diagrams).toHaveLength(4);

    project.name = 'Імпортований проєкт';
    await stubFilePickers(page, JSON.stringify(project));
    await page.keyboard.press('Control+o');
    await expect(page.locator('.tree-project-name')).toHaveText('Імпортований проєкт');
    await expect(page.locator('.tree-item')).toHaveCount(4);

    await stubFilePickers(page, '{"format":"щось інше"}');
    await page.keyboard.press('Control+o');
    await expect(page.locator('.toast-error')).toContainText('не є проєктом UML Studio');
});

test('E2E-11: перейменування й видалення діаграми з контекстного меню', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await page.locator('.tree-item', { hasText: 'Автентифікація' }).click({ button: 'right' });
    await page.locator('.context-menu button', { hasText: 'Перейменувати' }).click();
    await page.locator('.modal input').fill('Логін');
    await page.locator('.modal .btn-primary').click();
    await expect(page.locator('.tree-item', { hasText: 'Логін' })).toBeVisible();

    await page.locator('.tree-item', { hasText: 'Логін' }).click({ button: 'right' });
    await page.locator('.context-menu button', { hasText: 'Видалити' }).click();
    await expect(page.locator('.modal')).toContainText('Цю дію не можна скасувати');
    await page.locator('.modal .btn-danger').click();
    await expect(page.locator('.tree-item')).toHaveCount(3);
});

test('E2E-12: зміни зберігаються між запусками програми', async () => {
    ctx = await launchApp();
    await appendText(ctx.page, 'class Persisted');
    await expect(ctx.page.locator('.status-save')).toHaveText('● Усі зміни збережено');
    const userData = ctx.userData;
    await ctx.app.close();

    ctx = await launchApp(userData);
    await expect(ctx.page.locator('.canvas-content svg g[data-id="Persisted"]')).toBeVisible();
    expect(await activeSource(ctx.page)).toContain('class Persisted');
});

test('E2E-13: час відгуку типових дій не перевищує 2 с', async () => {
    const t0 = Date.now();
    ctx = await launchApp();
    const startup = Date.now() - t0;
    const { page } = ctx;
    const timings: Record<string, number> = { 'запуск програми до показу діаграми': startup };

    let t = Date.now();
    await openDiagram(page, 'Інтернет-магазин');
    await expect(page.locator('.canvas-content svg g[data-id="Order"]')).toBeVisible();
    timings['відкриття іншої діаграми'] = Date.now() - t;

    await openDiagram(page, 'Графічні фігури');
    await page.locator('.monaco-editor .view-lines').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    t = Date.now();
    await page.keyboard.insertText('class Measured');
    await expect(page.locator('.canvas-content svg g[data-id="Measured"]')).toBeVisible();
    timings['додавання елемента до появи на діаграмі'] = Date.now() - t;

    t = Date.now();
    await page.keyboard.press('Control+n');
    await page.locator('.kind-card', { hasText: 'Діаграма діяльності' }).click();
    await page.locator('.modal .btn-primary', { hasText: 'Створити' }).click();
    await expect(page.locator('.canvas-content svg g[data-id="Work"]')).toBeVisible();
    timings['створення діаграми'] = Date.now() - t;

    console.log(Object.entries(timings).map(([k, v]) => `TIMING;${k};${v}`).join('\n'));
    for (const [name, ms] of Object.entries(timings)) {
        if (name !== 'запуск програми до показу діаграми') expect(ms, name).toBeLessThan(2000);
    }
});

test('E2E-14: масштабування й панорамне переміщення полотна', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    const canvas = page.locator('.canvas');
    const content = page.locator('.canvas-content');
    const zoomText = page.locator('.zoom-value');
    const before = Number((await zoomText.textContent())!.replace('%', ''));
    const box = (await canvas.boundingBox())!;
    // Масштабування колесиком миші
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    await expect.poll(async () => Number((await zoomText.textContent())!.replace('%', ''))).toBeGreaterThan(before);
    await expect(page.locator('.statusbar')).toContainText(`Масштаб: ${(await zoomText.textContent())!}`);
    // Кнопка «Збільшити» та «Вписати у вікно»
    const afterWheel = Number((await zoomText.textContent())!.replace('%', ''));
    await page.locator('.canvas-controls button[title^="Збільшити"]').click();
    await expect.poll(async () => Number((await zoomText.textContent())!.replace('%', ''))).toBeGreaterThan(afterWheel);
    await page.locator('.canvas-controls button[title^="Вписати"]').click();
    await expect.poll(async () => Number((await zoomText.textContent())!.replace('%', ''))).toBe(before);
    // Панорамування перетягуванням порожньої ділянки полотна
    const transform = async () => (await content.getAttribute('style'))!;
    const start = await transform();
    await page.mouse.move(box.x + 15, box.y + box.height - 15);
    await page.mouse.down();
    await page.mouse.move(box.x + 135, box.y + box.height - 75, { steps: 8 });
    await page.mouse.up();
    await expect.poll(transform).not.toBe(start);
});

test('E2E-15: гарячі клавіші працюють у кириличній розкладці', async () => {
    ctx = await launchApp();
    const { page } = ctx;
    await stubFilePickers(page);
    // Емуляція натискань в українській розкладці: символ кириличний, фізична клавіша — латинська
    const press = (target: 'window' | 'editor', key: string, code: string, keyCode: number, shift = false) =>
        page.evaluate(({ target, key, code, keyCode, shift }) => {
            const el = target === 'editor' ? document.querySelector('.monaco-editor textarea')! : window;
            const init = { key, code, keyCode, which: keyCode, ctrlKey: true, shiftKey: shift, bubbles: true, cancelable: true };
            el.dispatchEvent(new KeyboardEvent('keydown', init));
            el.dispatchEvent(new KeyboardEvent('keyup', init));
        }, { target, key, code, keyCode, shift });

    // Ctrl+S («і» на місці S) — збереження проєкту у файл
    await press('window', 'і', 'KeyS', 83);
    await expect(page.locator('.toast-success', { hasText: '.umlproj.json' })).toBeVisible();
    // Ctrl+N («т» на місці N) — діалог нової діаграми
    await press('window', 'т', 'KeyN', 78);
    await expect(page.locator('.modal', { hasText: 'Нова діаграма' })).toBeVisible();
    await page.keyboard.press('Escape');
    // Ctrl+Shift+F («а» на місці F) — пошук
    await press('window', 'А', 'KeyF', 70, true);
    await expect(page.locator('.search-input input')).toBeVisible();
    await page.locator('.sidebar-tabs button', { hasText: 'Проєкт' }).click();
    // Ctrl+Z («я» на місці Z) у редакторі Monaco — скасування зміни
    const original = await activeSource(page);
    await appendText(page, 'class LayoutTest');
    await expect.poll(() => activeSource(page)).toContain('class LayoutTest');
    for (let i = 0; i < 4 && (await activeSource(page)) !== original; i++) await press('editor', 'я', 'KeyZ', 90);
    await expect.poll(() => activeSource(page)).toBe(original);
    // Ctrl+0 — вписати діаграму у вікно (масштаб змінюється)
    await page.locator('.canvas-controls button[title^="Збільшити"]').click();
    const zoomed = await page.locator('.zoom-value').textContent();
    await press('window', '0', 'Digit0', 48);
    await expect(page.locator('.zoom-value')).not.toHaveText(zoomed!);
});
