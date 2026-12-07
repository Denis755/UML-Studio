/**
 * Семантичний валідатор UML-моделі (компонент Semantic Validator).
 *
 * Перевіряє текстовий опис, який вже успішно розібрано синтаксично:
 *  - допустимість елементів і стрілок для обраного типу діаграми;
 *  - унікальність імен та існування елементів, на які посилаються зв'язки;
 *  - правила UML-нотації окремо для кожного типу діаграми.
 *
 * Кожне правило має код (наприклад, UML-CLS-03), який виводиться
 * у панелі проблем і використовується в модульних тестах.
 */
import type { AstNode, ValidationAcceptor, ValidationChecks } from 'langium';
import {
    isActivityNode, isActor, isClassifier, isFragment, isPackage, isParticipant,
    isRelationship, isSystemBoundary, isUseCase,
    type Classifier, type Diagram, type Element, type Relationship, type UmlAstType,
} from './generated/ast.js';
import type { UmlServices } from './uml-module.js';
import {
    allElements, allRelationships, buildSymbolTable, DIAGRAM_KIND_NAMES, elementKindName,
    isNamedElement, relationshipLabel, type NamedElement,
} from './uml-utils.js';

/** Типи вузлів, дозволені для кожного типу діаграми. */
const ALLOWED_ELEMENTS: Record<string, (e: Element) => boolean> = {
    classDiagram: e => isClassifier(e) || isPackage(e) || isRelationship(e),
    useCaseDiagram: e => isActor(e) || isUseCase(e) || isSystemBoundary(e) || isRelationship(e),
    sequenceDiagram: e => isActor(e) || isParticipant(e) || isFragment(e) || isRelationship(e),
    activityDiagram: e => isActivityNode(e) || isRelationship(e),
};

/** Стрілки, дозволені для кожного типу діаграми, з їхнім змістом. */
export const ALLOWED_ARROWS: Record<string, Record<string, string>> = {
    classDiagram: {
        '--': 'асоціація', '-->': 'спрямована асоціація', '--|>': 'узагальнення',
        '..|>': 'реалізація', '..>': 'залежність', '*--': 'композиція', 'o--': 'агрегація',
    },
    useCaseDiagram: {
        '--': 'асоціація', '-->': 'спрямована асоціація', '--|>': 'узагальнення', '..>': 'включення/розширення',
    },
    sequenceDiagram: {
        '->': 'синхронне повідомлення', '->>': 'асинхронне повідомлення', '-->': 'повідомлення-відповідь',
    },
    activityDiagram: {
        '->': 'потік керування', '-->': 'потік керування',
    },
};

const MULTIPLICITY_RE = /^(\d+|\*)(\.\.(\d+|\*))?$/;

/** Реєструє перевірки валідатора в реєстрі валідації Langium. */
export function registerUmlValidationChecks(services: UmlServices): void {
    const registry = services.validation.ValidationRegistry;
    const validator = services.validation.UmlValidator;
    const checks: ValidationChecks<UmlAstType> = {
        Diagram: validator.checkDiagram,
    };
    registry.register(checks, validator);
}

type Severity = 'error' | 'warning' | 'info';

export class UmlValidator {
    /** Точка входу: перевірка всієї діаграми. */
    checkDiagram(diagram: Diagram, accept: ValidationAcceptor): void {
        if (!diagram.kind) return;
        const report = <N extends AstNode>(severity: Severity, code: string, message: string, node: N, property?: string) => {
            accept(severity, message, { node, property, code } as never);
        };
        const symbols = buildSymbolTable(diagram);
        this.checkGeneral(diagram, symbols, report);
        switch (diagram.kind) {
            case 'classDiagram': this.checkClassDiagram(diagram, symbols, report); break;
            case 'useCaseDiagram': this.checkUseCaseDiagram(diagram, symbols, report); break;
            case 'sequenceDiagram': this.checkSequenceDiagram(diagram, symbols, report); break;
            case 'activityDiagram': this.checkActivityDiagram(diagram, symbols, report); break;
        }
    }

    // ------------------------------------------------------------------
    // Загальні правила
    // ------------------------------------------------------------------
    private checkGeneral(diagram: Diagram, symbols: Map<string, NamedElement>, report: Reporter): void {
        const kindName = DIAGRAM_KIND_NAMES[diagram.kind];
        const allowed = ALLOWED_ELEMENTS[diagram.kind];
        const arrows = ALLOWED_ARROWS[diagram.kind];
        const seen = new Map<string, NamedElement>();

        for (const e of allElements(diagram)) {
            if (!allowed(e)) {
                report('error', 'UML-GEN-01', `Елемент «${elementKindName(e)}» не може використовуватися на ${kindNameLocative(kindName)}.`, e);
                continue;
            }
            if (isNamedElement(e)) {
                const prev = seen.get(e.name);
                if (prev && prev !== e) {
                    report('error', 'UML-GEN-02', `Повторне оголошення елемента «${e.name}».`, e, 'name');
                } else {
                    seen.set(e.name, e);
                }
            }
            if (isRelationship(e)) {
                if (!(e.arrow in arrows)) {
                    const list = Object.entries(arrows).map(([a, n]) => `${a} (${n})`).join(', ');
                    report('error', 'UML-GEN-03', `Стрілка «${e.arrow}» недопустима: ${kindName}. Допустимі: ${list}.`, e, 'arrow');
                }
                for (const end of ['source', 'target'] as const) {
                    const name = e[end];
                    if (name && !symbols.has(name)) {
                        report('error', 'UML-GEN-04', `Елемент «${name}» не оголошено.`, e, end);
                    } else if (name && isPackage(symbols.get(name))) {
                        if (diagram.kind === 'classDiagram' && e.arrow !== '..>') {
                            report('error', 'UML-GEN-05', `Пакет «${name}» може бути кінцем лише залежності (..>).`, e, end);
                        }
                    }
                }
                for (const end of ['sourceMult', 'targetMult'] as const) {
                    const m = e[end];
                    if (m !== undefined) this.checkMultiplicity(m, e, end, report, diagram.kind);
                }
            }
        }
    }

    private checkMultiplicity(m: string, node: Relationship, property: string, report: Reporter, kind: string): void {
        if (kind !== 'classDiagram' && kind !== 'useCaseDiagram') {
            report('error', 'UML-GEN-06', 'Кратність можна задавати лише на діаграмах класів і варіантів використання.', node, property);
            return;
        }
        const match = MULTIPLICITY_RE.exec(m.trim());
        if (!match) {
            report('error', 'UML-GEN-07', `Некоректна кратність «${m}». Приклади: 1, *, 0..1, 1..*.`, node, property);
            return;
        }
        const lower = match[1], upper = match[3];
        if (upper !== undefined && lower === '*') {
            report('error', 'UML-GEN-07', `Нижня межа кратності «${m}» не може бути «*».`, node, property);
        } else if (upper !== undefined && upper !== '*' && Number(lower) > Number(upper)) {
            report('error', 'UML-GEN-07', `Нижня межа кратності «${m}» більша за верхню.`, node, property);
        }
    }

    // ------------------------------------------------------------------
    // Діаграма класів
    // ------------------------------------------------------------------
    private checkClassDiagram(diagram: Diagram, symbols: Map<string, NamedElement>, report: Reporter): void {
        const classifiers = allElements(diagram).filter(isClassifier);
        const relations = allRelationships(diagram);
        const parents = new Map<string, string[]>();
        const addParent = (child: string, parent: string) => {
            const list = parents.get(child) ?? [];
            list.push(parent);
            parents.set(child, list);
        };

        for (const c of classifiers) {
            // extends: клас -> клас, інтерфейс -> інтерфейс
            c.superTypes.forEach((name, i) => {
                const target = symbols.get(name);
                if (!target) {
                    report('error', 'UML-GEN-04', `Елемент «${name}» не оголошено.`, c, 'superTypes');
                    return;
                }
                if (name === c.name) {
                    report('error', 'UML-CLS-01', `«${c.name}» не може наслідувати сам себе.`, c, 'superTypes');
                    return;
                }
                if (!isClassifier(target) || c.kind === 'enum' || target.kind === 'enum') {
                    report('error', 'UML-CLS-02', `Узагальнення між «${c.name}» (${elementKindName(c)}) і «${name}» (${elementKindName(target)}) недопустиме.`, c, 'superTypes');
                    return;
                }
                if (c.kind !== target.kind) {
                    report('error', 'UML-CLS-03', c.kind === 'class'
                        ? `Клас «${c.name}» не може наслідувати інтерфейс «${name}»: використайте implements.`
                        : `Інтерфейс «${c.name}» не може наслідувати клас «${name}».`, c, 'superTypes');
                    return;
                }
                addParent(c.name, name);
                if (i === 1 && c.kind === 'class') {
                    report('warning', 'UML-CLS-04', `Клас «${c.name}» має кілька суперкласів (множинне наслідування).`, c, 'superTypes');
                }
            });
            // implements: клас/перелік -> інтерфейс
            for (const name of c.interfaces) {
                const target = symbols.get(name);
                if (!target) {
                    report('error', 'UML-GEN-04', `Елемент «${name}» не оголошено.`, c, 'interfaces');
                } else if (c.kind === 'interface') {
                    report('error', 'UML-CLS-05', `Інтерфейс «${c.name}» не може реалізовувати інтерфейс: використайте extends.`, c, 'interfaces');
                } else if (!isClassifier(target) || target.kind !== 'interface') {
                    report('error', 'UML-CLS-05', `«${name}» не є інтерфейсом, тому його не можна реалізувати.`, c, 'interfaces');
                }
            }
            this.checkMembers(c, report);
        }

        // Зв'язки між класами
        const compositionOwners = new Map<string, number>();
        for (const r of relations) {
            const s = symbols.get(r.source), t = symbols.get(r.target);
            if (!isClassifier(s) || !isClassifier(t)) continue;
            if (r.arrow === '--|>') {
                if (r.source === r.target) {
                    report('error', 'UML-CLS-01', `«${r.source}» не може наслідувати сам себе.`, r);
                } else if (s.kind === 'enum' || t.kind === 'enum') {
                    report('error', 'UML-CLS-02', `Перелік не може брати участь в узагальненні.`, r, 'arrow');
                } else if (s.kind !== t.kind) {
                    report('error', 'UML-CLS-03', s.kind === 'class'
                        ? `Клас «${s.name}» не може наслідувати інтерфейс «${t.name}»: використайте реалізацію (..|>).`
                        : `Інтерфейс «${s.name}» не може наслідувати клас «${t.name}».`, r, 'arrow');
                } else {
                    addParent(r.source, r.target);
                }
            }
            if (r.arrow === '..|>') {
                if (t.kind !== 'interface') {
                    report('error', 'UML-CLS-05', `Реалізація можлива лише для інтерфейсу, а «${t.name}» — ${elementKindName(t)}.`, r, 'target');
                } else if (s.kind === 'interface') {
                    report('error', 'UML-CLS-05', `Інтерфейс «${s.name}» не може реалізовувати інтерфейс: використайте узагальнення (--|>).`, r, 'arrow');
                }
            }
            if (r.arrow === '*--') {
                if (r.source === r.target) {
                    report('error', 'UML-CLS-07', `Клас «${r.source}» не може бути композитною частиною самого себе.`, r);
                }
                compositionOwners.set(r.target, (compositionOwners.get(r.target) ?? 0) + 1);
                if (r.sourceMult && r.sourceMult.trim() !== '1' && r.sourceMult.trim() !== '0..1') {
                    report('error', 'UML-CLS-08', `Кратність з боку цілого в композиції має бути 1 або 0..1, а не «${r.sourceMult}».`, r, 'sourceMult');
                }
            }
        }
        for (const [part, count] of compositionOwners) {
            if (count > 1) {
                const node = symbols.get(part)!;
                report('warning', 'UML-CLS-09', `«${part}» є частиною кількох композицій: частина може належати лише одному цілому одночасно.`, node, 'name');
            }
        }

        // Цикли наслідування
        const reported = new Set<string>();
        for (const c of classifiers) {
            const cycle = findCycle(c.name, parents);
            if (cycle && !reported.has(c.name)) {
                cycle.forEach(n => reported.add(n));
                report('error', 'UML-CLS-10', `Циклічне наслідування: ${cycle.join(' → ')}.`, c, 'name');
            }
        }

        // Ізольовані класи
        const connected = new Set<string>();
        for (const r of relations) { connected.add(r.source); connected.add(r.target); }
        for (const c of classifiers) {
            if (c.superTypes.length || c.interfaces.length) { connected.add(c.name); c.superTypes.forEach(n => connected.add(n)); c.interfaces.forEach(n => connected.add(n)); }
        }
        if (classifiers.length > 1) {
            for (const c of classifiers) {
                if (!connected.has(c.name)) {
                    report('info', 'UML-CLS-11', `«${c.name}» не має жодного зв'язку з іншими елементами.`, c, 'name');
                }
            }
        }
    }

    private checkMembers(c: Classifier, report: Reporter): void {
        const attributes = new Set<string>();
        const operations = new Set<string>();
        for (const m of c.members) {
            if (m.operation) {
                const signature = `${m.name}(${m.params.map(p => p.type ?? '').join(',')})`;
                if (operations.has(signature)) {
                    report('error', 'UML-CLS-12', `Операцію «${signature}» оголошено повторно в «${c.name}».`, m, 'name');
                }
                operations.add(signature);
                const paramNames = new Set<string>();
                for (const p of m.params) {
                    if (paramNames.has(p.name)) report('error', 'UML-CLS-13', `Параметр «${p.name}» повторюється в операції «${m.name}».`, p, 'name');
                    paramNames.add(p.name);
                }
                if (m.abstract && c.kind === 'class' && !c.abstract) {
                    report('warning', 'UML-CLS-14', `Клас «${c.name}» містить абстрактну операцію «${m.name}», тому має бути позначений як abstract.`, m, 'name');
                }
                if (m.abstract && m.static) {
                    report('error', 'UML-CLS-15', `Операція «${m.name}» не може бути одночасно abstract і static.`, m, 'name');
                }
                if (c.kind === 'interface' && m.visibility && m.visibility !== '+') {
                    report('warning', 'UML-CLS-16', `Операції інтерфейсу «${c.name}» мають бути публічними (+).`, m, 'visibility');
                }
            } else {
                if (attributes.has(m.name)) {
                    report('error', 'UML-CLS-12', `Атрибут «${m.name}» оголошено повторно в «${c.name}».`, m, 'name');
                }
                attributes.add(m.name);
                if (m.abstract) {
                    report('error', 'UML-CLS-15', `Атрибут «${m.name}» не може бути абстрактним.`, m, 'name');
                }
                if (c.kind === 'enum' && (m.type || m.visibility)) {
                    report('warning', 'UML-CLS-17', `Літерал переліку «${m.name}» не повинен мати типу або видимості.`, m, 'name');
                }
                if (m.multiplicity) {
                    const text = m.multiplicity.slice(1, -1);
                    const [lo, hi] = text.split('..');
                    if (hi !== undefined && hi !== '*' && lo !== '*' && Number(lo) > Number(hi)) {
                        report('error', 'UML-GEN-07', `Нижня межа кратності «${text}» більша за верхню.`, m, 'multiplicity');
                    }
                }
            }
        }
        if (c.kind === 'enum' && c.members.length === 0) {
            report('warning', 'UML-CLS-18', `Перелік «${c.name}» не містить жодного літерала.`, c, 'name');
        }
    }

    // ------------------------------------------------------------------
    // Діаграма варіантів використання
    // ------------------------------------------------------------------
    private checkUseCaseDiagram(diagram: Diagram, symbols: Map<string, NamedElement>, report: Reporter): void {
        const elements = allElements(diagram);
        const relations = allRelationships(diagram);
        const linkedToActor = new Set<string>();

        for (const r of relations) {
            const s = symbols.get(r.source), t = symbols.get(r.target);
            if (!s || !t) continue;
            const label = relationshipLabel(r)?.toLowerCase();
            if (r.arrow === '--' || r.arrow === '-->') {
                if (isActor(s) && isActor(t)) {
                    report('error', 'UML-UC-01', `Асоціація між акторами «${s.name}» і «${t.name}» недопустима.`, r, 'arrow');
                } else if (isUseCase(s) && isUseCase(t)) {
                    report('error', 'UML-UC-02', `Варіанти використання «${s.name}» і «${t.name}» не з'єднуються асоціацією: використайте ..> з include або extend.`, r, 'arrow');
                } else {
                    if (isActor(s) && isUseCase(t)) linkedToActor.add(t.name);
                    if (isActor(t) && isUseCase(s)) linkedToActor.add(s.name);
                }
            } else if (r.arrow === '--|>') {
                if (s.$type !== t.$type) {
                    report('error', 'UML-UC-03', `Узагальнення можливе лише між елементами одного виду: «${s.name}» (${elementKindName(s)}) і «${t.name}» (${elementKindName(t)}).`, r, 'arrow');
                } else if (s === t) {
                    report('error', 'UML-UC-03', `«${s.name}» не може узагальнювати сам себе.`, r);
                }
            } else if (r.arrow === '..>') {
                if (!isUseCase(s) || !isUseCase(t)) {
                    report('error', 'UML-UC-04', 'Відношення include/extend можливе лише між варіантами використання.', r, 'arrow');
                } else if (label !== 'include' && label !== 'extend') {
                    report('error', 'UML-UC-05', 'Залежність між варіантами використання повинна мати підпис include або extend (наприклад, «: include»).', r, 'arrow');
                } else if (s === t) {
                    report('error', 'UML-UC-04', `Варіант використання «${s.name}» не може включати або розширювати сам себе.`, r);
                }
            }
        }

        // Варіанти, що включаються/розширюють «прив'язаний» варіант, теж вважаються досяжними.
        let changed = true;
        while (changed) {
            changed = false;
            for (const r of relations) {
                if (r.arrow !== '..>' && r.arrow !== '--|>') continue;
                const label = relationshipLabel(r)?.toLowerCase();
                const [from, to] = label === 'extend' ? [r.target, r.source] : [r.source, r.target];
                if (r.arrow === '--|>') {
                    if (linkedToActor.has(r.target) && !linkedToActor.has(r.source)) { linkedToActor.add(r.source); changed = true; }
                } else if (linkedToActor.has(from) && !linkedToActor.has(to)) { linkedToActor.add(to); changed = true; }
            }
        }

        for (const e of elements) {
            if (isUseCase(e) && !linkedToActor.has(e.name)) {
                report('warning', 'UML-UC-06', `Варіант використання «${e.name}» не пов'язаний з жодним актором.`, e, 'name');
            }
            if (isSystemBoundary(e)) {
                for (const inner of e.elements) {
                    if (isActor(inner)) report('warning', 'UML-UC-07', `Актор «${inner.name}» має розташовуватися поза межами системи.`, inner, 'name');
                }
                if (!e.elements.some(isUseCase)) report('warning', 'UML-UC-08', `Межа системи «${e.label}» не містить варіантів використання.`, e, 'label');
            }
            if (isActor(e) && !relations.some(r => r.source === e.name || r.target === e.name)) {
                report('info', 'UML-UC-09', `Актор «${e.name}» не бере участі в жодному варіанті використання.`, e, 'name');
            }
        }
    }

    // ------------------------------------------------------------------
    // Діаграма послідовності
    // ------------------------------------------------------------------
    private checkSequenceDiagram(diagram: Diagram, symbols: Map<string, NamedElement>, report: Reporter): void {
        const elements = allElements(diagram);
        const relations = allRelationships(diagram);
        if (!relations.length) {
            report('info', 'UML-SEQ-01', 'Діаграма послідовності не містить жодного повідомлення.', diagram, 'kind');
        }
        for (const r of relations) {
            for (const end of ['source', 'target'] as const) {
                const el = symbols.get(r[end]);
                if (el && !isActor(el) && !isParticipant(el)) {
                    report('error', 'UML-SEQ-02', `«${r[end]}» не є учасником взаємодії.`, r, end);
                }
            }
            if (!relationshipLabel(r)) {
                report('warning', 'UML-SEQ-03', `Повідомлення від «${r.source}» до «${r.target}» не має назви.`, r, 'arrow');
            }
            if (r.arrow === '-->' && r.source === r.target) {
                report('warning', 'UML-SEQ-04', `Повідомлення-відповідь «${r.source}» самому собі не має сенсу.`, r, 'arrow');
            }
        }
        // Відповідь без попереднього синхронного виклику у зворотному напрямку
        const calls = new Set<string>();
        for (const r of relations) {
            if (r.arrow === '->') calls.add(`${r.source}>${r.target}`);
            if (r.arrow === '-->' && r.source !== r.target && !calls.has(`${r.target}>${r.source}`)) {
                report('warning', 'UML-SEQ-05', `Відповідь від «${r.source}» до «${r.target}» не має попереднього синхронного виклику.`, r, 'arrow');
            }
        }
        for (const e of elements) {
            if (isFragment(e)) {
                if (e.elseParts.length && e.kind !== 'alt') {
                    report('error', 'UML-SEQ-06', `Гілки else допустимі лише у фрагменті alt, а не ${e.kind}.`, e, 'kind');
                }
                if (!e.elements.length) report('warning', 'UML-SEQ-07', `Фрагмент ${e.kind} порожній.`, e, 'kind');
                if (!e.condition && e.kind !== 'par') report('warning', 'UML-SEQ-08', `Фрагмент ${e.kind} не має умови (захисного виразу).`, e, 'kind');
            }
            if ((isActor(e) || isParticipant(e)) && !relations.some(r => r.source === e.name || r.target === e.name)) {
                report('info', 'UML-SEQ-09', `Учасник «${e.name}» не надсилає й не отримує повідомлень.`, e, 'name');
            }
        }
    }

    // ------------------------------------------------------------------
    // Діаграма діяльності
    // ------------------------------------------------------------------
    private checkActivityDiagram(diagram: Diagram, symbols: Map<string, NamedElement>, report: Reporter): void {
        const nodes = allElements(diagram).filter(isActivityNode);
        const relations = allRelationships(diagram);
        const outgoing = new Map<string, Relationship[]>();
        const incoming = new Map<string, Relationship[]>();
        for (const r of relations) {
            (outgoing.get(r.source) ?? outgoing.set(r.source, []).get(r.source)!).push(r);
            (incoming.get(r.target) ?? incoming.set(r.target, []).get(r.target)!).push(r);
        }
        const starts = nodes.filter(n => n.kind === 'start');
        if (starts.length === 0) {
            report('error', 'UML-ACT-01', 'Діаграма діяльності не містить початкового вузла (start).', diagram, 'kind');
        } else if (starts.length > 1) {
            for (const s of starts.slice(1)) report('warning', 'UML-ACT-02', `Діаграма містить кілька початкових вузлів: «${s.name}».`, s, 'name');
        }
        if (nodes.length && !nodes.some(n => n.kind === 'end')) {
            report('warning', 'UML-ACT-03', 'Діаграма діяльності не містить кінцевого вузла (end).', diagram, 'kind');
        }
        for (const n of nodes) {
            const out = outgoing.get(n.name) ?? [];
            const inc = incoming.get(n.name) ?? [];
            switch (n.kind) {
                case 'start':
                    if (inc.length) report('error', 'UML-ACT-04', `Початковий вузол «${n.name}» не може мати вхідних потоків.`, n, 'name');
                    if (out.length !== 1) report('error', 'UML-ACT-05', `Початковий вузол «${n.name}» повинен мати рівно один вихідний потік.`, n, 'name');
                    break;
                case 'end':
                    if (out.length) report('error', 'UML-ACT-06', `Кінцевий вузол «${n.name}» не може мати вихідних потоків.`, n, 'name');
                    break;
                case 'decision':
                    if (out.length < 2) report('warning', 'UML-ACT-07', `Вузол рішення «${n.name}» повинен мати щонайменше два вихідні потоки.`, n, 'name');
                    for (const r of out) {
                        if (!relationshipLabel(r)) report('warning', 'UML-ACT-08', `Потік із вузла рішення «${n.name}» до «${r.target}» не має умови переходу.`, r, 'arrow');
                    }
                    break;
                case 'merge':
                    if (inc.length < 2) report('warning', 'UML-ACT-09', `Вузол злиття «${n.name}» повинен мати щонайменше два вхідні потоки.`, n, 'name');
                    if (out.length !== 1) report('warning', 'UML-ACT-09', `Вузол злиття «${n.name}» повинен мати один вихідний потік.`, n, 'name');
                    break;
                case 'fork':
                    if (out.length < 2) report('warning', 'UML-ACT-10', `Вузол розгалуження «${n.name}» повинен мати щонайменше два вихідні потоки.`, n, 'name');
                    break;
                case 'join':
                    if (inc.length < 2) report('warning', 'UML-ACT-11', `Вузол синхронізації «${n.name}» повинен мати щонайменше два вхідні потоки.`, n, 'name');
                    break;
                case 'action':
                    if (!out.length) report('warning', 'UML-ACT-12', `Дія «${n.name}» не має вихідного потоку (тупик).`, n, 'name');
                    break;
            }
        }
        // Досяжність від початкового вузла
        if (starts.length) {
            const reachable = new Set<string>();
            const queue = starts.map(s => s.name);
            while (queue.length) {
                const name = queue.shift()!;
                if (reachable.has(name)) continue;
                reachable.add(name);
                for (const r of outgoing.get(name) ?? []) queue.push(r.target);
            }
            for (const n of nodes) {
                if (!reachable.has(n.name)) report('warning', 'UML-ACT-13', `Вузол «${n.name}» недосяжний від початкового вузла.`, n, 'name');
            }
        }
        for (const r of relations) {
            if (r.source === r.target && symbols.has(r.source)) {
                report('error', 'UML-ACT-14', `Потік керування з вузла «${r.source}» у самого себе.`, r);
            }
        }
    }
}

type Reporter = <N extends AstNode>(severity: Severity, code: string, message: string, node: N, property?: string) => void;

function kindNameLocative(name: string): string {
    return name.replace('діаграма', 'діаграмі');
}

/** Пошук циклу в графі наслідування, що починається з вузла start. */
function findCycle(start: string, parents: Map<string, string[]>): string[] | undefined {
    const path: string[] = [];
    const onPath = new Set<string>();
    const visited = new Set<string>();
    const dfs = (node: string): string[] | undefined => {
        path.push(node);
        onPath.add(node);
        for (const p of parents.get(node) ?? []) {
            if (p === start) return [...path, p];
            if (!onPath.has(p) && !visited.has(p)) {
                const found = dfs(p);
                if (found) return found;
            }
        }
        path.pop();
        onPath.delete(node);
        visited.add(node);
        return undefined;
    };
    return dfs(start);
}
