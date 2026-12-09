/**
 * Canvas Editor: полотно перегляду діаграми з масштабуванням (коліщатко миші),
 * панорамуванням (перетягування) і виділенням елементів з переходом
 * до їх текстового опису.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DiagramSvg } from '../render/DiagramSvg';
import { useActiveDiagram, useAppStore } from '../store/app-store';
import { Icon } from './Icon';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function CanvasEditor() {
    const diagram = useActiveDiagram();
    const state = useAppStore(s => (s.activeId ? s.states[s.activeId] : undefined));
    const selection = useAppStore(s => s.selection);
    const fitRequest = useAppStore(s => s.fitRequest);
    const containerRef = useRef<HTMLDivElement>(null);
    const [view, setView] = useState({ zoom: 1, panX: 40, panY: 40 });
    const viewRef = useRef(view);
    viewRef.current = view;
    const fittedFor = useRef<string | null>(null);
    const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
    const layout = state?.layout;

    const applyView = useCallback((v: { zoom: number; panX: number; panY: number }) => {
        setView(v);
        useAppStore.getState().setZoom(v.zoom);
        const id = useAppStore.getState().activeId;
        if (id) useAppStore.getState().saveView(id, v);
    }, []);

    const fit = useCallback(() => {
        const el = containerRef.current;
        if (!el || !layout) return;
        const cw = el.clientWidth, ch = el.clientHeight;
        const zoom = clamp(Math.min((cw - 40) / layout.width, (ch - 40) / layout.height, 1.25), MIN_ZOOM, MAX_ZOOM);
        applyView({ zoom, panX: (cw - layout.width * zoom) / 2, panY: Math.max(20, (ch - layout.height * zoom) / 2) });
    }, [layout, applyView]);

    // Відновлення збереженого вигляду або вписування у вікно при першому показі діаграми
    useLayoutEffect(() => {
        if (!diagram || !layout) return;
        if (fittedFor.current === diagram.id) return;
        fittedFor.current = diagram.id;
        if (diagram.view) {
            setView(diagram.view);
            useAppStore.getState().setZoom(diagram.view.zoom);
        } else {
            fit();
        }
    }, [diagram, layout, fit]);

    useEffect(() => {
        if (fitRequest) fit();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fitRequest]);

    const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
        const el = containerRef.current;
        if (!el) return;
        const v = viewRef.current;
        const px = cx ?? el.clientWidth / 2, py = cy ?? el.clientHeight / 2;
        const zoom = clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM);
        const k = zoom / v.zoom;
        applyView({ zoom, panX: px - (px - v.panX) * k, panY: py - (py - v.panY) * k });
    }, [applyView]);

    // Масштабування коліщатком (неpasive-обробник, щоб заблокувати прокрутку сторінки)
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const rect = el.getBoundingClientRect();
            if (e.ctrlKey || e.metaKey || !e.shiftKey) {
                zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
            } else {
                const v = viewRef.current;
                applyView({ ...v, panX: v.panX - e.deltaY });
            }
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [zoomAt, applyView]);

    // Гарячі клавіші масштабу (за фізичною клавішею — незалежно від розкладки)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            if (e.code === 'Equal' || e.code === 'NumpadAdd') { e.preventDefault(); zoomAt(1.2); }
            else if (e.code === 'Minus' || e.code === 'NumpadSubtract') { e.preventDefault(); zoomAt(1 / 1.2); }
            else if (e.code === 'Digit0' || e.code === 'Numpad0') { e.preventDefault(); fit(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [zoomAt, fit]);

    const onMouseDown = (e: React.MouseEvent) => {
        if (e.button !== 0 && e.button !== 1) return;
        drag.current = { x: e.clientX, y: e.clientY, panX: view.panX, panY: view.panY, moved: false };
    };
    const onMouseMove = (e: React.MouseEvent) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 3) return;
        d.moved = true;
        setView(v => ({ ...v, panX: d.panX + dx, panY: d.panY + dy }));
    };
    const onMouseUp = () => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        if (d.moved) applyView(viewRef.current);
        else useAppStore.getState().select(null);
    };

    const onSelect = useCallback((elementId: string) => {
        const id = useAppStore.getState().activeId;
        if (id) useAppStore.getState().select({ diagramId: id, elementId }, true);
    }, []);

    const counts = state?.analysis?.diagnostics.reduce((acc, d) => { if (d.source === 'syntax') acc++; return acc; }, 0) ?? 0;

    return (
        <div className="canvas" ref={containerRef} onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}
            style={{ backgroundPosition: `${view.panX}px ${view.panY}px`, backgroundSize: `${20 * view.zoom}px ${20 * view.zoom}px`, cursor: drag.current?.moved ? 'grabbing' : 'default' }}>
            {layout && diagram && (
                <div className="canvas-content" style={{ transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}>
                    <DiagramSvg layout={layout} idPrefix="canvas" selectedId={selection?.diagramId === diagram.id ? selection.elementId : null}
                        onSelect={onSelect} showStatus title={diagram.name} />
                </div>
            )}
            {!diagram && <div className="canvas-empty">Оберіть або створіть діаграму в панелі проєкту</div>}
            {diagram && !layout && state?.analysis && <div className="canvas-empty">Виправте синтаксичні помилки, щоб побачити діаграму</div>}
            {state?.stale && layout && (
                <div className="canvas-banner"><Icon name="warning" size={14} /> Діаграму не оновлено: у тексті {counts} синтакс. помилк{counts === 1 ? 'а' : 'и'}. Показано останню коректну версію.</div>
            )}
            <div className="canvas-controls" onMouseDown={e => e.stopPropagation()}>
                <button title="Зменшити (Ctrl+−)" onClick={() => zoomAt(1 / 1.2)}><Icon name="zoomOut" /></button>
                <button className="zoom-value" title="Масштаб 100%" onClick={() => {
                    const el = containerRef.current;
                    if (el) zoomAt(1 / view.zoom, el.clientWidth / 2, el.clientHeight / 2);
                }}>{Math.round(view.zoom * 100)}%</button>
                <button title="Збільшити (Ctrl++)" onClick={() => zoomAt(1.2)}><Icon name="zoomIn" /></button>
                <button title="Вписати у вікно (Ctrl+0)" onClick={fit}><Icon name="fit" /></button>
            </div>
        </div>
    );
}
