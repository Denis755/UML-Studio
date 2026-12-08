# UML Studio

Програмне забезпечення для конструювання UML-діаграм на основі текстового опису (підхід «Docs-as-Code»).
Курсова робота з дисципліни «Компоненти програмної інженерії».

## Можливості

- чотири типи діаграм: класів, варіантів використання, послідовності, діяльності;
- редагування лише через текстовий опис власною мовою (DSL) з підсвічуванням синтаксису, автодоповненням і форматуванням;
- автоматичне оновлення діаграми під час введення тексту та автоматичне компонування елементів;
- синтаксична й семантична перевірка (56 правил UML-нотації з кодами `UML-GEN-…`, `UML-CLS-…`, `UML-UC-…`, `UML-SEQ-…`, `UML-ACT-…`);
- перехід від елемента на діаграмі, у дереві проєкту, у панелі проблем чи в результатах пошуку до відповідного фрагмента тексту;
- проєкти з кількома діаграмами (створення, перейменування, дублювання, видалення), автозбереження в IndexedDB;
- збереження й відкриття проєкту у файлі внутрішнього формату JSON (`*.umlproj.json`), імпорт/експорт тексту діаграми (`*.uml`);
- нечіткий пошук елементів у всіх діаграмах проєкту за назвою, типом, атрибутами й операціями;
- скасування й повторення змін (окрема історія для кожної діаграми);
- експорт у PNG (96–384 DPI) і SVG з прозорим або білим фоном та попереднім переглядом;
- настільна версія для Windows 10/11 x64 з інсталятором.

## Технології

TypeScript, React, Vite, Zustand, Monaco Editor, Langium (парсер на Chevrotain), elkjs (ELK Layered),
SVG, Dexie.js (IndexedDB), html-to-image, Electron + electron-builder (NSIS), Vitest.

## Структура (компоненти архітектури)

| Компонент | Файли |
|---|---|
| UI Shell | `src/App.tsx`, `src/components/MenuBar.tsx`, `src/components/Dialogs.tsx` |
| Code Editor | `src/components/CodeEditor.tsx`, `src/editor/monaco-setup.ts`, `src/editor/monaco-core.ts`, `src/editor/completion.ts` (контекстне автодоповнення) |
| History Manager | `src/editor/editor-bridge.ts` (окрема модель Monaco і стек змін на кожну діаграму) |
| DSL Parser | `src/language/uml.langium` (граматика), `src/language/generated/*` (згенеровано Langium), `src/language/uml-module.ts` |
| Syntax Validator | `src/language/uml-module.ts` (повідомлення лексера й парсера українською) |
| Semantic Validator | `src/language/uml-validator.ts` |
| Model Manager | `src/language/uml-analyzer.ts` (AST → UML-модель), `src/model/uml-model.ts`, `src/store/app-store.ts` |
| Layout Engine | `src/layout/layout-engine.ts` (ELK Layered; власний алгоритм для варіантів використання), `src/layout/sequence-layout.ts` |
| SVG Renderer | `src/render/DiagramSvg.tsx` |
| Canvas Editor | `src/components/CanvasEditor.tsx` |
| Export Manager | `src/export/export-manager.ts`, `src/components/ExportDialog.tsx` |
| Project Manager / Browser Storage | `src/storage/project-manager.ts`, `src/storage/db.ts` |
| Search Engine | `src/search/search-engine.ts`, `src/components/SearchPanel.tsx` |
| Electron | `electron/main.cjs` |

## Приклад опису діаграми

```
classDiagram "Графічні фігури"

interface Drawable { + draw(): void }

abstract class Shape implements Drawable {
    # color: Color
    + abstract area(): double
}

class Circle extends Shape { - radius: double }
enum Color { RED, GREEN, BLUE }

Shape --> Color
```

Повна довідка з мови — у застосунку (клавіша F1).

## Варіанти запуску

Готовий інсталятор для Windows 10/11 x64 можна завантажити зі сторінки [релізу v1.0.0](https://github.com/Denis755/UML-Studio/releases/tag/v1.0.0).

Для запуску з вихідного коду потрібен Node.js 22 або новіший. Програма має два варіанти запуску з однаковим функціоналом: у браузері та як настільний застосунок Windows (Electron).

| Команда | Що робить |
|---|---|
| `npm install` | встановлення залежностей (один раз) |
| `npm run dev` | **браузер**, режим розробки з гарячим перезавантаженням (http://localhost:5173) |
| `npm run dev:desktop` | **вікно Electron** із сервера розробки (спочатку в іншому терміналі `npm run dev`) |
| `npm run web` | **браузер**, зібрана версія (http://localhost:4173) |
| `npm run desktop` | **вікно Electron**, зібрана версія з `dist/` |
| `npm run dist` | інсталятор Windows: `release/UML-Studio-Setup-1.0.0.exe` |
| `npm test` | модульні тести (Vitest) |
| `npm run test:coverage` | модульні тести зі звітом про покриття (`coverage/`) |
| `npm run test:e2e` | збирання й наскрізні тести настільної версії (Playwright + Electron) |

Проєкти зберігаються в IndexedDB окремо для кожного варіанта (браузер і Electron мають різні сховища).
Щоб перенести проєкт між ними, збережіть його у файл (Ctrl+S) і відкрийте з файлу (Ctrl+O).

У PowerShell, де заборонено виконання скриптів, замість `npm` використовуйте `npm.cmd`.
