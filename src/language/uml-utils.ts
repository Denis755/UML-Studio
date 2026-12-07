/**
 * Допоміжні функції обходу AST діаграми, спільні для валідатора
 * та менеджера моделі.
 */
import { GrammarUtils } from 'langium';
import {
    isActivityNode, isActor, isClassifier, isFragment, isPackage, isParticipant,
    isRelationship, isSystemBoundary, isUseCase,
    type ActivityNode, type Actor, type Classifier, type Diagram, type Element,
    type ElsePart, type Fragment, type Package, type Participant, type Relationship,
    type SystemBoundary, type UseCase,
} from './generated/ast.js';

/** Елемент, що має власне ім'я і може бути кінцем зв'язку. */
export type NamedElement = Classifier | Package | Actor | UseCase | Participant | ActivityNode;

export function isNamedElement(e: unknown): e is NamedElement {
    return isClassifier(e) || isPackage(e) || isActor(e) || isUseCase(e)
        || isParticipant(e) || isActivityNode(e);
}

/** Контейнер, що містить вкладені елементи. */
export type ElementContainer = Diagram | Package | SystemBoundary | Fragment | ElsePart;

/** Повертає всі елементи діаграми з урахуванням вкладеності (у порядку тексту). */
export function allElements(container: ElementContainer): Element[] {
    const result: Element[] = [];
    const visit = (elements: Element[]) => {
        for (const e of elements) {
            result.push(e);
            if (isPackage(e) || isSystemBoundary(e)) visit(e.elements);
            if (isFragment(e)) {
                visit(e.elements);
                for (const part of e.elseParts) visit(part.elements);
            }
        }
    };
    visit(container.elements);
    return result;
}

export function allRelationships(diagram: Diagram): Relationship[] {
    return allElements(diagram).filter(isRelationship);
}

/** Таблиця символів: ім'я → перше оголошення елемента. */
export function buildSymbolTable(diagram: Diagram): Map<string, NamedElement> {
    const table = new Map<string, NamedElement>();
    for (const e of allElements(diagram)) {
        if (isNamedElement(e) && e.name && !table.has(e.name)) table.set(e.name, e);
    }
    return table;
}

/** Текст підпису зв'язку (рядок без лапок або виклик операції). */
export function relationshipLabel(r: Relationship): string | undefined {
    if (r.label !== undefined) return r.label;
    if (r.call !== undefined) {
        // Беремо вихідний текст виклику, щоб зберегти лапки й пробіли між аргументами.
        const cst = r.$cstNode ? GrammarUtils.findNodeForProperty(r.$cstNode, 'call') : undefined;
        return (cst?.text ?? r.call).replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ');
    }
    return undefined;
}

/** Назва діаграми українською для повідомлень. */
export const DIAGRAM_KIND_NAMES: Record<string, string> = {
    classDiagram: 'діаграма класів',
    useCaseDiagram: 'діаграма варіантів використання',
    sequenceDiagram: 'діаграма послідовності',
    activityDiagram: 'діаграма діяльності',
};

/** Людська назва виду елемента. */
export function elementKindName(e: Element): string {
    if (isClassifier(e)) return e.kind === 'class' ? (e.abstract ? 'абстрактний клас' : 'клас') : e.kind === 'interface' ? 'інтерфейс' : 'перелік';
    if (isPackage(e)) return 'пакет';
    if (isActor(e)) return 'актор';
    if (isUseCase(e)) return 'варіант використання';
    if (isSystemBoundary(e)) return 'межа системи';
    if (isParticipant(e)) return e.kind === 'database' ? 'база даних' : e.kind === 'object' ? 'об\'єкт' : 'учасник';
    if (isFragment(e)) return `комбінований фрагмент ${e.kind}`;
    if (isActivityNode(e)) {
        return ({
            start: 'початковий вузол', end: 'кінцевий вузол', action: 'дія', decision: 'вузол рішення',
            merge: 'вузол злиття', fork: 'вузол розгалуження', join: 'вузол синхронізації',
        } as Record<string, string>)[e.kind] ?? 'вузол';
    }
    return 'зв\'язок';
}
