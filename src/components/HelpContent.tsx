/** Довідка з синтаксису DSL (відкривається клавішею F1). */
import { useState } from 'react';
import { DIAGRAM_KINDS, type DiagramKind } from '../model/uml-model';
import { SAMPLE_ACTIVITY, SAMPLE_CLASS, SAMPLE_SEQUENCE, SAMPLE_USE_CASE } from '../model/samples';
import { useAppStore } from '../store/app-store';

const SAMPLES: Record<DiagramKind, string> = {
    classDiagram: SAMPLE_CLASS,
    useCaseDiagram: SAMPLE_USE_CASE,
    sequenceDiagram: SAMPLE_SEQUENCE,
    activityDiagram: SAMPLE_ACTIVITY,
};

const RULES: Record<DiagramKind, [string, string][]> = {
    classDiagram: [
        ['class Name { … }', 'клас'],
        ['abstract class Name { … }', 'абстрактний клас (над ім\'ям — «abstract», ім\'я курсивом)'],
        ['interface Name { … }', 'інтерфейс'],
        ['enum Name { A, B }', 'перелік'],
        ['class Name <<stereotype>>', 'стереотип (записується після імені класу)'],
        ['class C extends A', 'наслідування; те саме, що окремий рядок C --|> A'],
        ['class C implements I, J', 'реалізація інтерфейсів; те саме, що C ..|> I'],
        ['class C extends A implements I', 'обидва ключові слова разом (спочатку extends)'],
        ['+ - # ~', 'видимість: public, private, protected, package'],
        ['- name: Type [0..1]', 'атрибут з типом і кратністю'],
        ['+ op(a: int): void', 'операція з параметрами й типом результату'],
        ['static, abstract', 'модифікатори члена класу'],
        ['package name { … }', 'пакет з вкладеними класами'],
        ['A --|> B', 'узагальнення (успадкування)'],
        ['A ..|> I', 'реалізація інтерфейсу'],
        ['A -- B, A --> B', 'асоціація, спрямована асоціація'],
        ['A *-- B, A o-- B', 'композиція, агрегація (ромб біля A)'],
        ['A ..> B', 'залежність'],
        ['A "1" -- "0..*" B : role', 'кратності та підпис зв\'язку'],
    ],
    useCaseDiagram: [
        ['actor Id "Назва"', 'актор'],
        ['usecase Id "Назва"', 'варіант використання'],
        ['system "Назва" { … }', 'межа системи'],
        ['A -- U', 'асоціація актора з варіантом'],
        ['U1 ..> U2 : include', 'включення'],
        ['U1 ..> U2 : extend', 'розширення (U1 розширює U2)'],
        ['A --|> B', 'узагальнення акторів або варіантів'],
    ],
    sequenceDiagram: [
        ['actor Id "Назва"', 'учасник-актор'],
        ['participant Id "Назва"', 'учасник (object — об\'єкт, database — БД)'],
        ['A -> B : op(x)', 'синхронне повідомлення'],
        ['A ->> B : op', 'асинхронне повідомлення'],
        ['B --> A : result', 'повідомлення-відповідь'],
        ['alt "умова" { … } else "…" { … }', 'альтернатива'],
        ['opt "умова" { … }', 'необов\'язковий фрагмент'],
        ['loop "умова" { … }', 'цикл; par { … } — паралельне виконання'],
    ],
    activityDiagram: [
        ['start Id', 'початковий вузол'],
        ['end Id', 'кінцевий вузол'],
        ['action Id "Опис"', 'дія'],
        ['decision Id "Умова?"', 'вузол рішення'],
        ['merge Id', 'вузол злиття'],
        ['fork Id / join Id', 'розгалуження й синхронізація паралельних потоків'],
        ['A -> B', 'потік керування'],
        ['D -> B : "так"', 'потік з умовою переходу [так]'],
    ],
};

export function HelpContent() {
    const [kind, setKind] = useState<DiagramKind>('classDiagram');
    const s = useAppStore.getState();
    return (
        <div className="help">
            <p>
                Кожна діаграма описується окремим текстом. Перше слово задає тип діаграми, далі (необов'язково) — заголовок у лапках.
                Елементи оголошуються ключовими словами, зв'язки записуються як <code>Джерело стрілка Ціль</code>.
                Коментарі: <code>// …</code> та <code>/* … */</code>. Діаграма перебудовується автоматично під час введення тексту.
            </p>
            <div className="tabs">
                {DIAGRAM_KINDS.map(k => (
                    <button key={k.kind} className={kind === k.kind ? 'selected' : ''} onClick={() => setKind(k.kind)}>{k.short}</button>
                ))}
            </div>
            <div className="help-grid">
                <table className="help-table">
                    <tbody>
                        <tr><td><code>{kind}</code></td><td>перший рядок опису</td></tr>
                        {RULES[kind].map(([code, text]) => <tr key={code}><td><code>{code}</code></td><td>{text}</td></tr>)}
                    </tbody>
                </table>
                <div className="help-sample">
                    <pre>{SAMPLES[kind]}</pre>
                    {s.project && (
                        <button className="btn btn-small" onClick={() => void s.createDiagram(kind, `Приклад: ${DIAGRAM_KINDS.find(k => k.kind === kind)!.short}`, SAMPLES[kind])}>
                            Створити діаграму з цього прикладу
                        </button>
                    )}
                </div>
            </div>
            <p className="muted">
                Гарячі клавіші: Ctrl+S — зберегти проєкт у файл, Ctrl+O — відкрити з файлу, Ctrl+N — нова діаграма, Ctrl+E — експорт,
                Ctrl+Z / Ctrl+Y — скасувати / повторити, Ctrl+Space — автодоповнення, Ctrl+Shift+F — пошук елементів, Ctrl+0 — вписати діаграму у вікно,
                колесико миші — масштаб, перетягування полотна — панорамування.
            </p>
        </div>
    );
}
