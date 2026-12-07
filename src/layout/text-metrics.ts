/**
 * Вимірювання ширини тексту для розрахунку розмірів вузлів діаграми.
 * У браузері використовується Canvas 2D, у тестовому середовищі (Node.js) —
 * наближена оцінка за кількістю символів.
 */

export const FONT_FAMILY = "'Segoe UI', Arial, sans-serif";
export const FONT_SIZE = 13;
export const LINE_HEIGHT = 18;

/** Розміри фігури актора. */
export const ACTOR = { figureHeight: 54, minWidth: 56 };

let context: CanvasRenderingContext2D | null | undefined;

function getContext(): CanvasRenderingContext2D | null {
    if (context === undefined) {
        context = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    }
    return context;
}

export function measureText(text: string, options: { bold?: boolean; italic?: boolean; size?: number } = {}): number {
    const size = options.size ?? FONT_SIZE;
    const ctx = getContext();
    if (!ctx) return text.length * size * 0.58 * (options.bold ? 1.08 : 1);
    ctx.font = `${options.italic ? 'italic ' : ''}${options.bold ? 'bold ' : ''}${size}px ${FONT_FAMILY}`;
    return ctx.measureText(text).width;
}

/** Розбиває текст на рядки, що не перевищують задану ширину. */
export function wrapText(text: string, maxWidth: number, options: { bold?: boolean; size?: number } = {}): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (current && measureText(candidate, options) > maxWidth) {
            lines.push(current);
            current = word;
        } else {
            current = candidate;
        }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
}
