import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useAppStore } from './store/app-store';
import './styles.css';

declare global {
    interface Window { __UML_STUDIO__?: typeof useAppStore }
}

// Доступ до стану застосунку для наскрізних тестів (Playwright) — лише читання в тестах
window.__UML_STUDIO__ = useAppStore;

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
