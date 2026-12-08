/**
 * Головний процес Electron: створює вікно застосунку UML Studio
 * і завантажує зібраний вебзастосунок (dist/index.html).
 */
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('node:path');

// Окремий каталог даних (IndexedDB) — використовується наскрізними тестами,
// щоб не змінювати проєкти користувача
if (process.env.UML_STUDIO_USER_DATA) {
    app.setPath('userData', process.env.UML_STUDIO_USER_DATA);
}

function createWindow() {
    const win = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 1100,
        minHeight: 680,
        title: 'UML Studio',
        backgroundColor: '#f4f6fa',
        show: false,
        icon: path.join(__dirname, '..', 'dist', 'icon.png'),
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: false,
        },
    });

    // Власне меню реалізовано в інтерфейсі застосунку
    Menu.setApplicationMenu(null);

    win.once('ready-to-show', () => {
        win.maximize();
        win.show();
    });

    // Зовнішні посилання відкриваються у браузері за замовчуванням
    win.webContents.setWindowOpenHandler(({ url }) => {
        void shell.openExternal(url);
        return { action: 'deny' };
    });

    // Режим самоперевірки збірки: вивід консолі рендерера та знімок вікна у файл
    const screenshotPath = process.env.UML_STUDIO_SCREENSHOT;
    if (screenshotPath) {
        win.webContents.on('console-message', (event) => {
            console.log(`[renderer:${event.level}] ${event.message}`);
        });
        win.webContents.once('did-finish-load', () => {
            setTimeout(async () => {
                const image = await win.webContents.capturePage();
                require('node:fs').writeFileSync(screenshotPath, image.toPNG());
                app.quit();
            }, 6000);
        });
    }

    // Режим розробки (`npm run dev:desktop`): вікно завантажує застосунок із dev-сервера Vite
    // з гарячим перезавантаженням; інакше — зібрані файли з dist/.
    const devUrl = process.env.UML_STUDIO_DEV_URL ?? (process.argv.includes('--dev') ? 'http://localhost:5173' : undefined);
    if (devUrl) {
        win.webContents.once('did-fail-load', () => {
            dialog.showErrorBox('UML Studio', `Не вдалося підключитися до ${devUrl}.\nСпочатку запустіть сервер розробки командою «npm run dev».`);
            app.quit();
        });
        void win.loadURL(devUrl);
    } else {
        void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    }
}

app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
