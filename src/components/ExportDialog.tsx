/** Діалог експорту діаграми у PNG або SVG з попереднім переглядом. */
import { useMemo, useRef, useState } from 'react';
import {
    dataUrlToBlob, formatSize, renderPng, sanitizeFileName, saveFile, serializeSvg, type ExportFormat,
} from '../export/export-manager';
import { DiagramSvg } from '../render/DiagramSvg';
import { useActiveDiagram, useAppStore } from '../store/app-store';
import { Modal } from './Dialogs';
import { Icon } from './Icon';

const BACKGROUND = '#ffffff';

export function ExportDialog() {
    const diagram = useActiveDiagram()!;
    const layout = useAppStore(s => (s.activeId ? s.states[s.activeId]?.layout : undefined))!;
    const project = useAppStore(s => s.project)!;
    const [format, setFormat] = useState<ExportFormat>('png');
    const [scale, setScale] = useState(project.settings.exportScale);
    const [transparent, setTransparent] = useState(project.settings.exportTransparent);
    const [fileName, setFileName] = useState(sanitizeFileName(diagram.name));
    const [busy, setBusy] = useState(false);
    const renderRef = useRef<HTMLDivElement>(null);
    const store = useAppStore.getState();

    const width = Math.ceil(layout.width * scale);
    const height = Math.ceil(layout.height * scale);
    const background = transparent ? undefined : BACKGROUND;
    const svgSize = useMemo(() => {
        // Приблизна оцінка розміру SVG-файлу (після першого рендерингу)
        const el = renderRef.current?.querySelector('svg');
        return el ? serializeSvg(el).length : undefined;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [layout, transparent, busy, format]);

    const close = () => store.openDialog(null);

    const doExport = async () => {
        const container = renderRef.current;
        const svg = container?.querySelector('svg');
        if (!container || !svg) return;
        setBusy(true);
        try {
            let name: string | undefined;
            const base = sanitizeFileName(fileName);
            if (format === 'svg') {
                const clone = svg.cloneNode(true) as SVGSVGElement;
                clone.setAttribute('width', String(width));
                clone.setAttribute('height', String(height));
                const text = serializeSvg(clone);
                name = await saveFile(new Blob([text], { type: 'image/svg+xml' }), `${base}.svg`, 'Зображення SVG', 'image/svg+xml', ['.svg']);
            } else {
                const dataUrl = await renderPng(container, { format, scale, transparent, background: BACKGROUND });
                name = await saveFile(dataUrlToBlob(dataUrl), `${base}.png`, 'Зображення PNG', 'image/png', ['.png']);
            }
            if (name) {
                store.toast('success', `Діаграму експортовано у файл «${name}».`);
                close();
            }
        } catch (e) {
            store.toast('error', `Помилка експорту: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal title="Експорт діаграми" onClose={close} wide
            footer={<>
                <span className="muted">{width} × {height} px{format === 'svg' && svgSize ? ` · ≈ ${formatSize(svgSize)}` : ''}</span>
                <div className="spacer" />
                <button className="btn" onClick={close}>Скасувати</button>
                <button className="btn btn-primary" onClick={doExport} disabled={busy || !fileName.trim()}>
                    <Icon name="export" /> {busy ? 'Експорт…' : 'Експортувати'}
                </button>
            </>}>
            <div className="export-layout">
                <div className="export-options">
                    <div className="field">
                        <span>Формат</span>
                        <div className="format-grid">
                            <button className={`format-card${format === 'png' ? ' selected' : ''}`} onClick={() => setFormat('png')}>
                                <strong>PNG</strong><small>Растрове зображення</small>
                            </button>
                            <button className={`format-card${format === 'svg' ? ' selected' : ''}`} onClick={() => setFormat('svg')}>
                                <strong>SVG</strong><small>Векторна графіка</small>
                            </button>
                        </div>
                    </div>
                    <div className="field">
                        <span>{format === 'png' ? 'Роздільна здатність' : 'Масштаб'}</span>
                        <div className="segmented">
                            {[1, 2, 3, 4].map(v => (
                                <button key={v} className={scale === v ? 'selected' : ''} onClick={() => setScale(v)}>
                                    {format === 'png' ? `${v * 96} DPI` : `${v * 100}%`}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="field">
                        <span>Фон</span>
                        <div className="segmented">
                            <button className={!transparent ? 'selected' : ''} onClick={() => setTransparent(false)}>Білий</button>
                            <button className={transparent ? 'selected' : ''} onClick={() => setTransparent(true)}>Прозорий</button>
                        </div>
                    </div>
                    <label className="field">
                        <span>Ім'я файлу</span>
                        <div className="input-suffix">
                            <input value={fileName} onChange={e => setFileName(e.target.value)} />
                            <span>.{format}</span>
                        </div>
                    </label>
                    <p className="hint">Після натискання «Експортувати» відкриється вікно вибору місця збереження файлу.</p>
                </div>
                <div className="export-preview">
                    <span className="preview-label">Попередній перегляд</span>
                    <div className={`preview-box${transparent ? ' checker' : ''}`}>
                        <DiagramSvg layout={layout} idPrefix="preview" background={background} />
                    </div>
                </div>
            </div>
            {/* Невидимий повнорозмірний рендер, з якого формується файл */}
            <div className="export-render" ref={renderRef} aria-hidden="true">
                <DiagramSvg layout={layout} idPrefix="export" background={background} title={diagram.name} />
            </div>
        </Modal>
    );
}
