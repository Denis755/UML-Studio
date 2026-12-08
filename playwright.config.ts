import { defineConfig } from '@playwright/test';

/**
 * Наскрізні (E2E) тести настільної версії UML Studio.
 * Перед запуском потрібна збірка dist/ (npm run build); тести запускають
 * Electron з окремим тимчасовим каталогом даних.
 */
export default defineConfig({
    testDir: 'e2e',
    timeout: 60_000,
    expect: { timeout: 10_000 },
    fullyParallel: false,
    workers: 1,
    reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
    use: {
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
    },
});
