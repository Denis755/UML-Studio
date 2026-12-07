/**
 * Шаблони текстових описів для нових діаграм кожного типу
 * та демонстраційний проєкт.
 */
import type { DiagramKind } from './uml-model';

export const EMPTY_TEMPLATES: Record<DiagramKind, string> = {
    classDiagram: `classDiagram "Нова діаграма класів"

class Example {
    - id: int
    + getId(): int
}
`,
    useCaseDiagram: `useCaseDiagram "Нова діаграма варіантів використання"

actor User "Користувач"
usecase Login "Увійти в систему"

User -- Login
`,
    sequenceDiagram: `sequenceDiagram "Нова діаграма послідовності"

actor User "Користувач"
participant App "Застосунок"

User -> App : request()
App --> User : "відповідь"
`,
    activityDiagram: `activityDiagram "Нова діаграма діяльності"

start Begin
action Work "Виконати дію"
end Finish

Begin -> Work
Work -> Finish
`,
};

export const SAMPLE_CLASS = `classDiagram "Графічні фігури"

// Інтерфейс і абстрактний базовий клас
interface Drawable {
    + draw(): void
}

abstract class Shape implements Drawable {
    # color: Color
    # position: Point
    + move(dx: double, dy: double): void
    + abstract area(): double
}

class Circle extends Shape {
    - radius: double
    + area(): double
    + draw(): void
}

class Rectangle extends Shape {
    - width: double
    - height: double
    + area(): double
    + draw(): void
}

class Point {
    + x: double
    + y: double
}

enum Color { RED, GREEN, BLUE }

class Canvas <<singleton>> {
    - static instance: Canvas
    + static getInstance(): Canvas
    + render(): void
}

class ShapeFactory {
    + create(type: String): Shape
}

Canvas "1" *-- "0..*" Shape : shapes
Shape --> Point
Shape --> Color
ShapeFactory ..> Shape : "«create»"
`;

export const SAMPLE_USE_CASE = `useCaseDiagram "Інтернет-магазин"

actor Customer "Покупець"
actor Guest "Гість"
actor Manager "Менеджер"
actor Payment "Платіжна система"

system "Інтернет-магазин" {
    usecase Browse "Переглянути каталог"
    usecase Order "Оформити замовлення"
    usecase Pay "Оплатити замовлення"
    usecase Coupon "Застосувати купон"
    usecase Manage "Керувати товарами"
}

Guest -- Browse
Customer --|> Guest
Customer -- Order
Order ..> Pay : include
Coupon ..> Order : extend
Pay -- Payment
Manager -- Manage
`;

export const SAMPLE_SEQUENCE = `sequenceDiagram "Автентифікація користувача"

actor User "Користувач"
participant UI "Вебінтерфейс"
participant Auth "AuthService"
database DB "База даних"

User -> UI : login(email, password)
UI -> Auth : authenticate(email, password)
Auth -> DB : findUser(email)
DB --> Auth : user

alt "пароль правильний" {
    Auth --> UI : token
    UI --> User : "головна сторінка"
} else "пароль неправильний" {
    Auth --> UI : "помилка 401"
    UI --> User : "повідомлення про помилку"
}

loop "кожні 15 хв" {
    UI ->> Auth : refresh(token)
}
`;

export const SAMPLE_ACTIVITY = `activityDiagram "Оформлення замовлення"

start Begin
action Fill "Заповнити форму замовлення"
decision Valid "Дані коректні?"
action Fix "Виправити помилки"
fork Split
action Pay "Оплатити замовлення"
action Notify "Надіслати лист-підтвердження"
join Sync
action Ship "Передати на доставку"
end Finish

Begin -> Fill
Fill -> Valid
Valid -> Fix : "ні"
Fix -> Fill
Valid -> Split : "так"
Split -> Pay
Split -> Notify
Pay -> Sync
Notify -> Sync
Sync -> Ship
Ship -> Finish
`;

export const DEMO_DIAGRAMS: { name: string; kind: DiagramKind; source: string }[] = [
    { name: 'Графічні фігури', kind: 'classDiagram', source: SAMPLE_CLASS },
    { name: 'Інтернет-магазин', kind: 'useCaseDiagram', source: SAMPLE_USE_CASE },
    { name: 'Автентифікація', kind: 'sequenceDiagram', source: SAMPLE_SEQUENCE },
    { name: 'Оформлення замовлення', kind: 'activityDiagram', source: SAMPLE_ACTIVITY },
];
