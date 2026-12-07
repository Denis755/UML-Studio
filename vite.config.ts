import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// base: './' — відносні шляхи, щоб збірка працювала з file:// в Electron
export default defineConfig({
    base: './',
    plugins: [react()],
    resolve: {
        alias: {
            // Прямий доступ до ESM-модулів Monaco (ядро редактора без вбудованих мов)
            'monaco-esm': fileURLToPath(new URL('./node_modules/monaco-editor/esm/vs', import.meta.url)),
        },
    },
    server: { port: 5173, strictPort: true },
    build: {
        outDir: 'dist',
        chunkSizeWarningLimit: 8000,
        target: 'es2022',
    },
    worker: { format: 'es' },
    test: {
        environment: 'node',
        include: ['tests/**/*.test.ts'],
    },
});
