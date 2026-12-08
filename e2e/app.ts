/** Допоміжні функції наскрізних тестів: запуск Electron і типові дії користувача. */
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Launched { app: ElectronApplication; page: Page; userData: string }

/** Запускає застосунок із чистим (або заданим) каталогом даних і чекає на демонстраційний проєкт. */
export async function launchApp(userData = fs.mkdtempSync(path.join(os.tmpdir(), 'uml-studio-e2e-'))): Promise<Launched> {
    const app = await electron.launch({
        args: ['.'],
        cwd: process.cwd(),
        env: { ...process.env, UML_STUDIO_USER_DATA: userData },
    });
    const page = await app.firstWindow();
    await page.waitForSelector('.tree-item', { timeout: 20_000 });
    await expect(page.locator('.canvas-content svg')).toBeVisible();
    return { app, page, userData };
}

/** Текст активної діаграми зі стану застосунку. */
export function activeSource(page: Page): Promise<string> {
    return page.evaluate(() => {
        const s = window.__UML_STUDIO__!.getState();
        return s.diagrams.find(d => d.id === s.activeId)?.source ?? '';
    });
}

/** Дописує текст у кінець опису діаграми через редактор Monaco. */
export async function appendText(page: Page, text: string): Promise<void> {
    await page.locator('.monaco-editor .view-lines').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    for (const line of text.split('\n')) {
        await page.keyboard.type(line, { delay: 5 });
        await page.keyboard.press('Escape');
        if (line !== text.split('\n').at(-1)) await page.keyboard.press('Enter');
    }
}

/** Відкриває діаграму в дереві проєкту за назвою. */
export async function openDiagram(page: Page, name: string): Promise<void> {
    await page.locator('.tree-item', { hasText: name }).click();
    await expect(page.locator('.pane-header').first()).toContainText(name);
}

/**
 * Підміняє системні вікна вибору файлу (File System Access API):
 * збережені файли потрапляють у window.__saved, відкриття повертає заданий текст.
 */
export async function stubFilePickers(page: Page, openText?: string): Promise<void> {
    await page.evaluate((text) => {
        const w = window as unknown as Record<string, unknown>;
        w.__saved = [];
        w.showSaveFilePicker = async ({ suggestedName }: { suggestedName: string }) => ({
            name: suggestedName,
            createWritable: async () => ({
                write: async (blob: Blob) => {
                    const head = Array.from(new Uint8Array(await blob.slice(0, 8).arrayBuffer()));
                    const isText = !blob.type.includes('png');
                    const dataUrl = isText ? null : await new Promise<string>(resolve => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result as string);
                        reader.readAsDataURL(blob);
                    });
                    (w.__saved as unknown[]).push({ name: suggestedName, type: blob.type, size: blob.size, head, text: isText ? await blob.text() : null, dataUrl });
                },
                close: async () => undefined,
            }),
        });
        if (text !== undefined) {
            w.showOpenFilePicker = async () => [{ getFile: async () => new File([text], 'project.umlproj.json') }];
        }
    }, openText);
}

export function savedFiles(page: Page): Promise<{ name: string; type: string; size: number; head: number[]; text: string | null; dataUrl: string | null }[]> {
    return page.evaluate(() => (window as unknown as { __saved: never[] }).__saved);
}
