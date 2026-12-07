/**
 * Export Manager: експорт діаграм у формати SVG і PNG,
 * а також збереження файлів (проєкту, тексту DSL) на диск.
 *
 * SVG отримується серіалізацією DOM-подання діаграми (XMLSerializer),
 * PNG — растеризацією цього подання бібліотекою html-to-image.
 */
import { toPng } from 'html-to-image';

export type ExportFormat = 'svg' | 'png';

export interface ExportOptions {
    format: ExportFormat;
    /** Масштаб зображення (для PNG — множник роздільної здатності). */
    scale: number;
    transparent: boolean;
    background: string;
}

/** Серіалізує SVG-елемент у самодостатній SVG-документ. */
export function serializeSvg(svg: SVGSVGElement): string {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.setAttribute('version', '1.1');
    const xml = new XMLSerializer().serializeToString(clone);
    return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n${xml}`;
}

/** Растеризує контейнер з діаграмою у PNG (data URL). */
export async function renderPng(container: HTMLElement, options: ExportOptions): Promise<string> {
    const svg = container.querySelector('svg');
    return toPng(container, {
        pixelRatio: options.scale,
        backgroundColor: options.transparent ? undefined : options.background,
        width: svg?.width.baseVal.value,
        height: svg?.height.baseVal.value,
        // Контейнер рендеру прихований за межами екрана — у копії скидаємо позиціювання.
        style: { position: 'static', left: '0', top: '0', transform: 'none' },
        cacheBust: true,
        skipFonts: true,
    });
}

export function dataUrlToBlob(dataUrl: string): Blob {
    const [header, data] = dataUrl.split(',');
    const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'application/octet-stream';
    const bytes = atob(data);
    const arr = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    return new Blob([arr], { type: mime });
}

export function sanitizeFileName(name: string): string {
    return name.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').slice(0, 120) || 'diagram';
}

interface SavePickerWindow {
    showSaveFilePicker?: (options: {
        suggestedName: string;
        types: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<{ createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>; name: string }>;
    showOpenFilePicker?: (options: {
        types: { description: string; accept: Record<string, string[]> }[];
        multiple?: boolean;
    }) => Promise<{ getFile(): Promise<File> }[]>;
}

/**
 * Зберігає файл, даючи користувачеві обрати шлях (File System Access API),
 * а якщо API недоступне — через стандартне завантаження браузера.
 * Повертає ім'я збереженого файлу або undefined, якщо користувач скасував дію.
 */
export async function saveFile(blob: Blob, suggestedName: string, description: string, mime: string, extensions: string[]): Promise<string | undefined> {
    const w = window as unknown as SavePickerWindow;
    if (w.showSaveFilePicker) {
        try {
            const handle = await w.showSaveFilePicker({ suggestedName, types: [{ description, accept: { [mime]: extensions } }] });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            return handle.name;
        } catch (e) {
            if (e instanceof DOMException && e.name === 'AbortError') return undefined;
            // Інші помилки — переходимо до запасного варіанта
        }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return suggestedName;
}

/** Відкриває текстовий файл, обраний користувачем. */
export async function openTextFile(accept: string, description: string): Promise<{ name: string; text: string } | undefined> {
    const w = window as unknown as SavePickerWindow;
    if (w.showOpenFilePicker) {
        try {
            const [handle] = await w.showOpenFilePicker({ types: [{ description, accept: { 'application/octet-stream': accept.split(',') } }] });
            const file = await handle.getFile();
            return { name: file.name, text: await file.text() };
        } catch (e) {
            if (e instanceof DOMException && e.name === 'AbortError') return undefined;
        }
    }
    return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.onchange = async () => {
            const file = input.files?.[0];
            resolve(file ? { name: file.name, text: await file.text() } : undefined);
        };
        input.oncancel = () => resolve(undefined);
        input.click();
    });
}

/** Приблизний розмір файлу для відображення користувачеві. */
export function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    return `${(bytes / 1024 / 1024).toFixed(2)} МБ`;
}
